import base64
import uuid

from django.core.files.base import ContentFile
from django.http import FileResponse, HttpResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.audit import write_audit
from accounts.invites import issue_invite
from accounts.models import User
from accounts.permissions import HasModulePermission
from accounts.serializers import UserSerializer, UserWriteSerializer

from .esign import provider_config, send_signature_request
from .lifecycle import refresh_contract_status, refresh_contracts
from .models import (
    CompanyProfile,
    Contract,
    ContractAnnex,
    ContractSignature,
    Employee,
    EmployeeDocument,
    EmploymentHistory,
    Payslip,
    PayrollPeriod,
)
from .pdf import build_contract_pdf
from .serializers import (
    CompanyProfileSerializer,
    ContractAnnexSerializer,
    ContractSerializer,
    ContractSignatureSerializer,
    EmployeeDocumentSerializer,
    EmployeeSerializer,
    EmploymentHistorySerializer,
    PayslipSerializer,
    PayrollPeriodSerializer,
)


def _trace_kwargs(model, user, creating=False):
    fields = {field.name for field in model._meta.fields}
    extra = {}
    if creating and "created_by" in fields:
        extra["created_by"] = user
    if "updated_by" in fields:
        extra["updated_by"] = user
    return extra


def _employee_filter(queryset, request, field="employee_id"):
    employee_id = request.query_params.get("employee")
    if employee_id:
        queryset = queryset.filter(**{field: employee_id})
    return queryset


class AuditMixin:
    module = ""

    def perform_create(self, serializer):
        obj = serializer.save(**_trace_kwargs(serializer.Meta.model, self.request.user, creating=True))
        write_audit(self.request.user, self.module, "create", f"Registro creado en {self.module}: {getattr(obj, 'code', obj.pk)}", obj)

    def perform_update(self, serializer):
        obj = serializer.save(**_trace_kwargs(serializer.instance.__class__, self.request.user))
        write_audit(self.request.user, self.module, "edit", f"Registro actualizado en {self.module}: {getattr(obj, 'code', obj.pk)}", obj)

    def perform_destroy(self, instance):
        label = getattr(instance, "code", instance.pk)
        write_audit(self.request.user, self.module, "delete", f"Registro dado de baja en {self.module}: {label}", instance)
        if hasattr(instance, "soft_delete"):
            instance.soft_delete(self.request.user)
            return
        instance.delete()


class CompanyProfileView(APIView):
    permission_classes = [IsAuthenticated, HasModulePermission]
    module = "settings"

    def get(self, request):
        return Response(CompanyProfileSerializer(CompanyProfile.current()).data)

    def patch(self, request):
        if not request.user.has_module_perm("settings", "edit"):
            return Response({"detail": "Sin permiso para editar la configuración."}, status=status.HTTP_403_FORBIDDEN)
        profile = CompanyProfile.current()
        serializer = CompanyProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        write_audit(request.user, "settings", "edit", "Configuración de la empresa actualizada", profile)
        return Response(serializer.data)


class SignatureProviderView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not (
            request.user.has_module_perm("contracts", "view")
            or request.user.has_module_perm("hr", "view")
            or request.user.has_module_perm("settings", "view")
        ):
            return Response({"detail": "Sin permiso para consultar la firma electrónica."}, status=status.HTTP_403_FORBIDDEN)
        config = provider_config()
        config.pop("api_key", None)
        config.pop("api_url", None)
        return Response(config)


class EmployeeViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Employee.objects.select_related("farm", "pontoon", "account").all()
    serializer_class = EmployeeSerializer
    permission_classes = [HasModulePermission]
    module = "hr"

    def get_permissions(self):
        if getattr(self, "action", "") in {"list", "retrieve", "file", "account"}:
            return [IsAuthenticated()]
        return super().get_permissions()

    def _can_view_all(self, user):
        return (
            user.has_module_perm("hr", "edit")
            or user.has_module_perm("hr", "create")
            or user.has_module_perm("contracts", "view")
            or (user.has_module_perm("hr", "view") and not user.employee_id)
        )

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if self._can_view_all(user):
            return qs
        if user.employee_id and (user.has_module_perm("hr", "view") or user.has_module_perm("contracts", "view")):
            return qs.filter(pk=user.employee_id)
        return qs.none()

    def retrieve(self, request, *args, **kwargs):
        employee = self.get_object()
        if not (
            self._can_view_all(request.user)
            or request.user.employee_id == employee.id
        ):
            return Response({"detail": "Sin permiso para ver esta ficha."}, status=status.HTTP_403_FORBIDDEN)
        return super().retrieve(request, *args, **kwargs)

    @action(detail=True, methods=["get"])
    def file(self, request, pk=None):
        employee = self.get_object()
        if not (self._can_view_all(request.user) or request.user.employee_id == employee.id):
            return Response({"detail": "Sin permiso para ver esta ficha."}, status=status.HTTP_403_FORBIDDEN)

        contracts = Contract.objects.filter(employee=employee).select_related("previous_contract").prefetch_related("annexes", "signatures")
        refresh_contracts(contracts)
        payslips = Payslip.objects.filter(employee=employee).select_related("period")
        account = getattr(employee, "account", None)
        current_contract = next(
            (item for item in contracts if item.status in {Contract.Status.ACTIVE, Contract.Status.EXPIRING, Contract.Status.SIGNED}),
            contracts.first() if contracts else None,
        )
        return Response(
            {
                "employee": EmployeeSerializer(employee).data,
                "account": UserSerializer(account).data if account else None,
                "documents": EmployeeDocumentSerializer(employee.documents.all(), many=True).data,
                "history": EmploymentHistorySerializer(employee.history.all(), many=True).data,
                "contracts": ContractSerializer(contracts, many=True).data,
                "annexes": ContractAnnexSerializer(ContractAnnex.objects.filter(contract__employee=employee), many=True).data,
                "signatures": ContractSignatureSerializer(
                    ContractSignature.objects.filter(contract__employee=employee).select_related("contract", "contract__employee"),
                    many=True,
                ).data,
                "payslips": PayslipSerializer(payslips, many=True).data if request.user.has_module_perm("payroll", "view") or request.user.employee_id == employee.id else [],
                "contracted_salary": str(current_contract.salary) if current_contract and current_contract.salary is not None else None,
                "signature_provider": {key: value for key, value in provider_config().items() if key not in {"api_key", "api_url"}},
            }
        )

    @action(detail=True, methods=["post"])
    def account(self, request, pk=None):
        employee = self.get_object()
        if not request.user.has_module_perm("users", "edit") and not request.user.has_module_perm("users", "create"):
            return Response({"detail": "Sin permiso para vincular o crear la cuenta de usuario."}, status=status.HTTP_403_FORBIDDEN)

        user_id = request.data.get("user")
        if user_id:
            if not request.user.has_module_perm("users", "edit"):
                return Response({"detail": "Sin permiso para vincular una cuenta existente."}, status=status.HTTP_403_FORBIDDEN)
            account = User.objects.filter(pk=user_id).first()
            if not account:
                return Response({"detail": "La cuenta indicada no existe."}, status=status.HTTP_400_BAD_REQUEST)
            if account.employee_id and account.employee_id != employee.id:
                return Response({"detail": "Esa cuenta ya está vinculada a otro trabajador."}, status=status.HTTP_400_BAD_REQUEST)
            if getattr(employee, "account", None) and employee.account_id != account.id:
                return Response({"detail": "Este trabajador ya tiene una cuenta vinculada."}, status=status.HTTP_400_BAD_REQUEST)
            account.employee = employee
            update_fields = ["employee"]
            if not account.personal_email and employee.email:
                account.personal_email = employee.email.strip().lower()
                update_fields.append("personal_email")
            account.save(update_fields=update_fields)
            write_audit(request.user, "users", "edit", f"Cuenta {account.code} vinculada a {employee.code}", account)
            return Response({"account": UserSerializer(account).data, "employee": EmployeeSerializer(employee).data})

        if not request.user.has_module_perm("users", "create"):
            return Response({"detail": "Sin permiso para crear la cuenta de usuario."}, status=status.HTTP_403_FORBIDDEN)
        if getattr(employee, "account", None):
            return Response({"detail": "Este trabajador ya tiene una cuenta vinculada."}, status=status.HTTP_400_BAD_REQUEST)
        personal_email = str(request.data.get("personal_email") or request.data.get("email") or employee.email or "").strip().lower()
        payload = {
            "personal_email": personal_email,
            "first_name": request.data.get("first_name") or employee.first_name,
            "last_name": request.data.get("last_name") or employee.last_name,
            "account_type": request.data.get("account_type") or "standard",
            "role": request.data.get("role"),
            "employee": employee.id,
            "permissions": request.data.get("permissions"),
            "full_access": request.data.get("full_access", False),
            "send_invite": True,
        }
        serializer = UserWriteSerializer(data=payload)
        serializer.is_valid(raise_exception=True)
        account = serializer.save()
        sent, url, destination, reason = issue_invite(account)
        write_audit(request.user, "users", "create", f"Cuenta {account.code} creada desde la ficha {employee.code} con usuario {account.email}", account)
        write_audit(
            request.user,
            "users",
            "invite",
            f"Invitación {'enviada' if sent else 'generada'} para {account.email}"
            + (f" al correo personal {destination}" if destination else ""),
            account,
        )
        data = UserSerializer(account).data
        data["invite_sent"] = sent
        data["activation_url"] = url
        data["invite_email"] = destination
        data["invite_reason"] = reason
        return Response({"account": data, "employee": EmployeeSerializer(employee).data}, status=status.HTTP_201_CREATED)


class EmployeeDocumentViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = EmployeeDocument.objects.all()
    serializer_class = EmployeeDocumentSerializer
    permission_classes = [HasModulePermission]
    module = "hr"

    def get_queryset(self):
        return _employee_filter(super().get_queryset(), self.request)

    def perform_create(self, serializer):
        obj = serializer.save(uploaded_by=self.request.user)
        write_audit(self.request.user, "hr", "create", "Documento de trabajador cargado", obj)


class EmploymentHistoryViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = EmploymentHistory.objects.all()
    serializer_class = EmploymentHistorySerializer
    permission_classes = [HasModulePermission]
    module = "hr"

    def get_queryset(self):
        return _employee_filter(super().get_queryset(), self.request)

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        write_audit(self.request.user, "hr", "create", "Historial laboral registrado", obj)


class ContractViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Contract.objects.select_related("employee", "previous_contract").prefetch_related("annexes", "signatures").all()
    serializer_class = ContractSerializer
    permission_classes = [HasModulePermission]
    module = "contracts"

    def get_permissions(self):
        if getattr(self, "action", "") in {"pdf", "sign", "signed_file"}:
            return [IsAuthenticated()]
        return super().get_permissions()

    def get_queryset(self):
        qs = _employee_filter(super().get_queryset(), self.request)
        user = self.request.user
        if user.has_module_perm("contracts", "edit") or user.has_module_perm("contracts", "create"):
            return qs
        if user.employee_id:
            return qs.filter(employee_id=user.employee_id)
        if user.has_module_perm("contracts", "view"):
            return qs
        return qs.none()

    def list(self, request, *args, **kwargs):
        refresh_contracts(self.filter_queryset(self.get_queryset()))
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        refresh_contract_status(self.get_object())
        return super().retrieve(request, *args, **kwargs)

    def perform_create(self, serializer):
        extra = _trace_kwargs(Contract, self.request.user, creating=True)
        extra.setdefault("status", Contract.Status.DRAFT)
        obj = serializer.save(**extra)
        write_audit(self.request.user, self.module, "create", f"Registro creado en {self.module}: {getattr(obj, 'code', obj.pk)}", obj)

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        contract = self.get_object()
        if not (
            request.user.has_module_perm("contracts", "view")
            or request.user.has_module_perm("contracts", "export")
            or request.user.employee_id == contract.employee_id
        ):
            return Response({"detail": "Sin permiso para ver este contrato."}, status=status.HTTP_403_FORBIDDEN)
        pdf_bytes = build_contract_pdf(contract)
        filename = f"{contract.code or f'contrato-{contract.pk}'}.pdf"
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        disposition = "inline" if request.query_params.get("inline") == "1" else "attachment"
        response["Content-Disposition"] = f'{disposition}; filename="{filename}"'
        response["Cache-Control"] = "no-store"
        write_audit(request.user, "contracts", "export", f"PDF de contrato {contract.code or contract.pk}", contract)
        return response

    @action(detail=True, methods=["get"], url_path="signed-file")
    def signed_file(self, request, pk=None):
        contract = self.get_object()
        if not (
            request.user.has_module_perm("contracts", "view")
            or request.user.has_module_perm("contracts", "export")
            or request.user.employee_id == contract.employee_id
        ):
            return Response({"detail": "Sin permiso para descargar este documento."}, status=status.HTTP_403_FORBIDDEN)
        source = contract.signed_document or contract.document
        if not source:
            return self.pdf(request, pk)
        filename = source.name.rsplit("/", 1)[-1]
        response = FileResponse(source.open("rb"), as_attachment=True, filename=filename)
        write_audit(request.user, "contracts", "export", f"Documento firmado de {contract.code}", contract)
        return response

    @action(detail=True, methods=["post"], url_path="upload-document")
    def upload_document(self, request, pk=None):
        contract = self.get_object()
        uploaded = request.FILES.get("document") or request.FILES.get("file")
        if not uploaded:
            return Response({"detail": "Adjunta el PDF del contrato."}, status=status.HTTP_400_BAD_REQUEST)
        target = str(request.data.get("target") or "document")
        if target == "signed_document":
            contract.signed_document.save(uploaded.name, uploaded, save=False)
        else:
            contract.document.save(uploaded.name, uploaded, save=False)
        contract.updated_by = request.user
        contract.save()
        write_audit(request.user, "contracts", "edit", f"Documento cargado en contrato {contract.code}", contract)
        return Response(ContractSerializer(contract).data)

    @action(detail=True, methods=["post"], url_path="send-for-signature")
    def send_for_signature(self, request, pk=None):
        contract = self.get_object()
        if not (request.user.has_module_perm("contracts", "edit") or request.user.has_module_perm("contracts", "approve")):
            return Response({"detail": "Sin permiso para enviar el contrato a firma."}, status=status.HTTP_403_FORBIDDEN)

        company = CompanyProfile.current()
        config = provider_config()
        parties = [
            {
                "party": ContractSignature.Party.WORKER,
                "signer_name": contract.employee.full_name,
                "signer_email": contract.employee.email,
                "signer_rut": contract.employee.rut or "",
            },
            {
                "party": ContractSignature.Party.COMPANY,
                "signer_name": company.representative_name,
                "signer_email": company.email,
                "signer_rut": company.representative_rut,
            },
        ]
        created = []
        for item in parties:
            signature = ContractSignature.objects.create(
                contract=contract,
                party=item["party"],
                signer_name=item["signer_name"],
                signer_email=item["signer_email"] or "",
                signer_rut=item["signer_rut"] or "",
                method=ContractSignature.Method.PROVIDER,
                provider=config["provider"],
                status=ContractSignature.Status.PENDING,
                created_by=request.user,
                updated_by=request.user,
            )
            result = send_signature_request(
                {
                    "contract": contract.code,
                    "party": item["party"],
                    "signer_name": item["signer_name"],
                    "signer_email": item["signer_email"],
                    "signer_rut": item["signer_rut"],
                }
            )
            signature.status = ContractSignature.Status.SENT if result["ok"] else ContractSignature.Status.FAILED
            signature.provider_reference = result["reference"]
            signature.notes = result["detail"]
            signature.save(update_fields=["status", "provider_reference", "notes", "updated_at"])
            created.append(signature)

        contract.status = Contract.Status.PENDING_SIGNATURE
        contract.signature_provider = config["provider"]
        contract.updated_by = request.user
        contract.save(update_fields=["status", "signature_provider", "updated_by", "updated_at"])
        write_audit(request.user, "contracts", "approve", f"Contrato {contract.code} enviado a firma", contract)
        return Response(
            {
                "contract": ContractSerializer(contract).data,
                "signatures": ContractSignatureSerializer(created, many=True).data,
                "provider": {key: value for key, value in config.items() if key not in {"api_key", "api_url"}},
            }
        )

    @action(detail=True, methods=["post"])
    def renew(self, request, pk=None):
        contract = self.get_object()
        if not request.user.has_module_perm("contracts", "create"):
            return Response({"detail": "Sin permiso para renovar contratos."}, status=status.HTTP_403_FORBIDDEN)
        start_date = request.data.get("start_date")
        if not start_date:
            return Response({"detail": "Indica la fecha de inicio de la renovación."}, status=status.HTTP_400_BAD_REQUEST)
        kind = request.data.get("kind") or contract.kind
        end_date = request.data.get("end_date") or None
        if kind == Contract.Kind.FIXED and not end_date:
            return Response({"detail": "Un contrato a plazo fijo requiere fecha de término."}, status=status.HTTP_400_BAD_REQUEST)
        renewed = Contract.objects.create(
            employee=contract.employee,
            previous_contract=contract,
            version=(contract.version or 1) + 1,
            kind=kind,
            status=Contract.Status.DRAFT,
            start_date=start_date,
            end_date=end_date,
            position=request.data.get("position") or contract.position,
            duties=request.data.get("duties") if "duties" in request.data else contract.duties,
            workplace=request.data.get("workplace") if "workplace" in request.data else contract.workplace,
            schedule=request.data.get("schedule") if "schedule" in request.data else contract.schedule,
            weekly_hours=request.data.get("weekly_hours") if "weekly_hours" in request.data else contract.weekly_hours,
            meal_minutes=request.data.get("meal_minutes") if "meal_minutes" in request.data else contract.meal_minutes,
            salary=request.data.get("salary") if "salary" in request.data else contract.salary,
            payment_method=request.data.get("payment_method") if "payment_method" in request.data else contract.payment_method,
            payment_period=request.data.get("payment_period") if "payment_period" in request.data else contract.payment_period,
            benefits=request.data.get("benefits") if "benefits" in request.data else contract.benefits,
            contract_place=request.data.get("contract_place") if "contract_place" in request.data else contract.contract_place,
            contract_date=request.data.get("contract_date") or timezone.localdate(),
            created_by=request.user,
            updated_by=request.user,
        )
        if request.data.get("close_previous", True):
            contract.status = Contract.Status.ENDED
            contract.updated_by = request.user
            contract.save(update_fields=["status", "updated_by", "updated_at"])
        write_audit(request.user, "contracts", "create", f"Contrato {contract.code} renovado como {renewed.code}", renewed)
        return Response(ContractSerializer(renewed).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def sign(self, request, pk=None):
        contract = self.get_object()
        party = str(request.data.get("party", "")).strip()
        signature = str(request.data.get("signature", ""))
        name = str(request.data.get("name", "")).strip()
        if party not in {"worker", "company"}:
            return Response({"detail": "Indica si firma el trabajador o la empresa."}, status=status.HTTP_400_BAD_REQUEST)
        if not signature.startswith("data:image"):
            return Response({"detail": "La firma es obligatoria."}, status=status.HTTP_400_BAD_REQUEST)

        if party == "worker":
            if request.user.employee_id != contract.employee_id and not request.user.has_module_perm("contracts", "edit"):
                return Response({"detail": "Solo el trabajador o un encargado puede registrar esta firma."}, status=status.HTTP_403_FORBIDDEN)
            if contract.worker_signed_at:
                return Response({"detail": "El trabajador ya firmó este contrato."}, status=status.HTTP_400_BAD_REQUEST)
        else:
            if not (request.user.has_module_perm("contracts", "approve") or request.user.has_module_perm("contracts", "edit")):
                return Response({"detail": "Solo la empresa puede registrar esta firma."}, status=status.HTTP_403_FORBIDDEN)
            if contract.company_signed_at:
                return Response({"detail": "La empresa ya firmó este contrato."}, status=status.HTTP_400_BAD_REQUEST)

        header, encoded = signature.split(",", 1)
        extension = "png" if "png" in header else "jpg"
        image = ContentFile(base64.b64decode(encoded), name=f"{party}-{contract.pk}-{uuid.uuid4().hex[:8]}.{extension}")
        now = timezone.now()
        if party == "worker":
            contract.worker_signature.save(image.name, image, save=False)
            contract.worker_signed_name = name or contract.employee.full_name
            contract.worker_signed_at = now
            signer_name = contract.worker_signed_name
            signer_email = contract.employee.email
            signer_rut = contract.employee.rut or ""
        else:
            company = CompanyProfile.current()
            contract.company_signature.save(image.name, image, save=False)
            contract.company_signed_name = name or company.representative_name
            contract.company_signed_at = now
            signer_name = contract.company_signed_name
            signer_email = company.email
            signer_rut = company.representative_rut
        ContractSignature.objects.create(
            contract=contract,
            party=party,
            signer_name=signer_name,
            signer_email=signer_email or "",
            signer_rut=signer_rut or "",
            method=ContractSignature.Method.INTERNAL,
            status=ContractSignature.Status.SIGNED,
            notes="Constancia interna. Una imagen de firma no equivale automáticamente a una firma electrónica avanzada.",
            signed_at=now,
            created_by=request.user,
            updated_by=request.user,
        )
        if contract.worker_signed_at and contract.company_signed_at:
            contract.sign_status = Contract.SignStatus.SIGNED
            contract.status = Contract.Status.SIGNED
        elif contract.status == Contract.Status.DRAFT:
            contract.status = Contract.Status.PENDING_SIGNATURE
        contract.save()
        refresh_contract_status(contract)
        write_audit(request.user, "contracts", "approve", f"Constancia interna {party} en contrato {contract.code}", contract)
        return Response(ContractSerializer(contract).data)


class ContractAnnexViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = ContractAnnex.objects.select_related("contract").all()
    serializer_class = ContractAnnexSerializer
    permission_classes = [HasModulePermission]
    module = "contracts"

    def get_queryset(self):
        qs = super().get_queryset()
        qs = _employee_filter(qs, self.request, field="contract__employee_id")
        contract_id = self.request.query_params.get("contract")
        if contract_id:
            qs = qs.filter(contract_id=contract_id)
        return qs


class ContractSignatureViewSet(AuditMixin, viewsets.ReadOnlyModelViewSet):
    queryset = ContractSignature.objects.select_related("contract", "contract__employee").all()
    serializer_class = ContractSignatureSerializer
    permission_classes = [HasModulePermission]
    module = "contracts"

    def get_queryset(self):
        qs = _employee_filter(super().get_queryset(), self.request, field="contract__employee_id")
        status_value = self.request.query_params.get("status")
        if status_value:
            qs = qs.filter(status=status_value)
        return qs


class PayrollPeriodViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = PayrollPeriod.objects.all()
    serializer_class = PayrollPeriodSerializer
    permission_classes = [HasModulePermission]
    module = "payroll"


class PayslipViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Payslip.objects.select_related("employee", "period").all()
    serializer_class = PayslipSerializer
    permission_classes = [HasModulePermission]
    module = "payroll"

    def get_queryset(self):
        return _employee_filter(super().get_queryset(), self.request)

    def perform_create(self, serializer):
        slip = serializer.save()
        slip.compute_net()
        slip.save(update_fields=["net_pay"])
        write_audit(self.request.user, "payroll", "create", f"Liquidación registrada para {slip.employee.full_name}", slip)

    def perform_update(self, serializer):
        slip = serializer.save()
        slip.compute_net()
        slip.save(update_fields=["net_pay"])
        write_audit(self.request.user, "payroll", "edit", f"Liquidación actualizada {slip.pk}", slip)

    @action(detail=False, methods=["get"])
    def monthly_report(self, request):
        period_id = request.query_params.get("period")
        qs = self.get_queryset()
        if period_id:
            qs = qs.filter(period_id=period_id)
        data = PayslipSerializer(qs, many=True).data
        return Response({"count": len(data), "results": data})
