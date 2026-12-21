from django.db.models import Q
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.audit import write_audit
from accounts.notify import notify_employees
from accounts.permissions import HasModulePermission
from workforce.models import Employee
from workforce.serializers import EmployeeSerializer
from workforce.views import AuditMixin, _trace_kwargs

from .models import (
    Farm,
    Logbook,
    LogbookAttachment,
    LogbookHistory,
    LogbookMember,
    Pontoon,
    PontoonDocument,
    ServiceAttachment,
    ServiceLog,
    ServiceOther,
    ServiceStaff,
    ServiceTransport,
    WorkAttachment,
    WorkOrder,
    WorkProgress,
)
from .serializers import (
    FarmSerializer,
    LogbookAttachmentSerializer,
    LogbookMemberSerializer,
    LogbookSerializer,
    PontoonDocumentSerializer,
    PontoonSerializer,
    ServiceAttachmentSerializer,
    ServiceLogSerializer,
    ServiceOtherSerializer,
    ServiceStaffSerializer,
    ServiceTransportSerializer,
    WorkAttachmentSerializer,
    WorkOrderSerializer,
    WorkProgressSerializer,
)


def scope_pontoons(qs, user, field="pontoon_id"):
    ids = user.scoped_pontoon_ids()
    if ids is None:
        return qs
    return qs.filter(**{f"{field}__in": ids})


class FarmViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Farm.objects.all()
    serializer_class = FarmSerializer
    permission_classes = [HasModulePermission]
    module = "pontoons"


class PontoonViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Pontoon.objects.select_related("farm", "supervisor").all()
    serializer_class = PontoonSerializer
    permission_classes = [HasModulePermission]
    module = "pontoons"

    def get_queryset(self):
        return scope_pontoons(super().get_queryset(), self.request.user, field="id")


class PontoonDocumentViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = PontoonDocument.objects.all()
    serializer_class = PontoonDocumentSerializer
    permission_classes = [HasModulePermission]
    module = "pontoons"


class WorkOrderViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = WorkOrder.objects.select_related("pontoon").prefetch_related("workers", "progress").all()
    serializer_class = WorkOrderSerializer
    permission_classes = [HasModulePermission]
    module = "work_orders"

    def get_queryset(self):
        qs = scope_pontoons(super().get_queryset(), self.request.user)
        user = self.request.user
        if user.has_module_perm("work_orders", "approve") or user.has_module_perm("work_orders", "create"):
            return qs
        if user.employee_id:
            return qs.filter(workers=user.employee_id).distinct()
        return qs

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        write_audit(self.request.user, "work_orders", "create", f"Orden creada: {obj.title}", obj)
        notify_employees(
            list(obj.workers.values_list("id", flat=True)),
            "assignment",
            f"Trabajo asignado {obj.code}",
            obj.title,
        )

    def perform_update(self, serializer):
        obj = serializer.save(**_trace_kwargs(serializer.instance.__class__, self.request.user))
        write_audit(self.request.user, "work_orders", "edit", f"Orden actualizada: {obj.title}", obj)
        notify_employees(
            list(obj.workers.values_list("id", flat=True)),
            "work",
            f"Trabajo actualizado {obj.code}",
            obj.get_status_display(),
        )


class WorkProgressViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = WorkProgress.objects.all()
    serializer_class = WorkProgressSerializer
    permission_classes = [HasModulePermission]
    module = "work_orders"

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        write_audit(self.request.user, "work_orders", "edit", "Avance de trabajo registrado", obj)


class WorkAttachmentViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = WorkAttachment.objects.all()
    serializer_class = WorkAttachmentSerializer
    permission_classes = [HasModulePermission]
    module = "work_orders"


def logbook_member_ids(book):
    ids = {book.worker_id, book.author_id, book.supervisor_id}
    ids.update(book.members.values_list("employee_id", flat=True))
    ids.update(book.participants.values_list("id", flat=True))
    return {value for value in ids if value}


class LogbookViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Logbook.objects.select_related("pontoon", "pontoon__farm", "author", "worker", "supervisor", "pontoon__supervisor").prefetch_related("history", "participants", "attachments", "members", "members__employee").all()
    serializer_class = LogbookSerializer
    permission_classes = [HasModulePermission]
    module = "logbooks"

    def get_queryset(self):
        qs = scope_pontoons(super().get_queryset(), self.request.user)
        user = self.request.user
        worker_id = self.request.query_params.get("worker")
        if user.has_module_perm("logbooks", "edit") or user.has_module_perm("logbooks", "approve") or user.has_module_perm("hr", "view"):
            if worker_id:
                qs = qs.filter(
                    Q(worker_id=worker_id)
                    | Q(author_id=worker_id)
                    | Q(supervisor_id=worker_id)
                    | Q(participants=worker_id)
                    | Q(members__employee_id=worker_id, members__is_deleted=False)
                ).distinct()
            return qs
        if user.employee_id:
            qs = qs.filter(
                Q(worker_id=user.employee_id)
                | Q(author_id=user.employee_id)
                | Q(supervisor_id=user.employee_id)
                | Q(participants=user.employee_id)
                | Q(members__employee_id=user.employee_id, members__is_deleted=False)
            ).distinct()
            if worker_id and str(worker_id) != str(user.employee_id):
                return qs.none()
            return qs
        return qs.none()

    def perform_create(self, serializer):
        extra = {"created_by": self.request.user}
        if not serializer.validated_data.get("recorded_at"):
            extra["recorded_at"] = timezone.now()
        if not serializer.validated_data.get("assigned_at"):
            extra["assigned_at"] = timezone.localdate()
        if not serializer.validated_data.get("work_done"):
            extra["work_done"] = serializer.validated_data.get("title") or ""
        obj = serializer.save(**extra)
        names = ", ".join(member.employee.full_name for member in obj.members.all()) or "equipo"
        LogbookHistory.objects.create(logbook=obj, changed_by=self.request.user, summary=f"Bitácora creada para {names}")
        write_audit(self.request.user, "logbooks", "create", f"Bitácora registrada para {names}", obj)
        notify_employees(
            list(obj.members.values_list("employee_id", flat=True)),
            "assignment",
            f"Trabajo asignado {obj.code}",
            obj.title or obj.work_done,
        )

    def perform_update(self, serializer):
        obj = serializer.save()
        LogbookHistory.objects.create(logbook=obj, changed_by=self.request.user, summary="Bitácora actualizada")
        write_audit(self.request.user, "logbooks", "edit", "Bitácora actualizada", obj)

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        book = self.get_object()
        user = request.user
        employee_id = request.data.get("employee") or user.employee_id
        member = book.members.filter(employee_id=employee_id).first() if employee_id else None
        is_owner = user.employee_id and user.employee_id in logbook_member_ids(book)
        can_manage = user.has_module_perm("logbooks", "edit") or user.has_module_perm("logbooks", "approve")
        if not can_manage and (not is_owner or (employee_id and int(employee_id) != user.employee_id)):
            return Response({"detail": "Solo el trabajador asignado o un administrador puede registrar el cumplimiento."}, status=403)
        if not member and employee_id:
            return Response({"detail": "El trabajador no participa en esta bitácora."}, status=400)
        completed_at = request.data.get("completed_at") or timezone.localdate()
        if member:
            member.completed_at = completed_at
            member.check_out = member.check_out or completed_at
            member.status = Logbook.Status.REVIEW
            if request.data.get("observations"):
                member.observations = str(request.data.get("observations"))
            member.updated_by = user
            member.save()
            LogbookHistory.objects.create(
                logbook=book,
                changed_by=user,
                summary=f"Cumplimiento de {member.employee.full_name} registrado el {member.completed_at}",
            )
        pending = book.members.exclude(status__in=[Logbook.Status.REVIEW, Logbook.Status.DONE]).exists()
        book.completed_at = completed_at if not pending else book.completed_at
        book.status = Logbook.Status.REVIEW if not pending else Logbook.Status.IN_PROGRESS
        if request.data.get("observations") and can_manage and not member:
            book.observations = str(request.data.get("observations"))
        book.updated_by = user
        book.save()
        write_audit(user, "logbooks", "edit", f"Cumplimiento registrado en {book.code}", book)
        book = self.get_queryset().get(pk=book.pk)
        return Response(LogbookSerializer(book).data)

    @action(detail=True, methods=["post"], url_path="member")
    def member(self, request, pk=None):
        book = self.get_object()
        user = request.user
        employee_id = request.data.get("employee")
        member = book.members.filter(employee_id=employee_id).first()
        if not member:
            return Response({"detail": "El trabajador no participa en esta bitácora."}, status=400)
        can_manage = user.has_module_perm("logbooks", "edit") or user.has_module_perm("logbooks", "approve")
        if not can_manage and user.employee_id != member.employee_id:
            return Response({"detail": "Solo puedes actualizar tu propia participación."}, status=403)
        for field in ("status", "observations", "check_in", "check_out", "completed_at", "lodging"):
            if field in request.data:
                value = request.data.get(field)
                setattr(member, field, value if value not in ("", None) or field in {"observations", "lodging"} else None)
        member.updated_by = user
        member.save()
        LogbookHistory.objects.create(
            logbook=book,
            changed_by=user,
            summary=f"Participación de {member.employee.full_name} actualizada",
        )
        write_audit(user, "logbooks", "edit", f"Participación actualizada en {book.code}", book)
        return Response(LogbookMemberSerializer(member).data)

    @action(detail=False, methods=["get"])
    def workers(self, request):
        employees = Employee.objects.select_related("farm", "pontoon", "pontoon__supervisor").all()
        if request.user.employee_id and not (
            request.user.has_module_perm("hr", "view") or request.user.has_module_perm("logbooks", "edit")
        ):
            employees = employees.filter(pk=request.user.employee_id)
        return Response(EmployeeSerializer(employees, many=True).data)

    @action(detail=False, methods=["get"], url_path="worker-file")
    def worker_file(self, request):
        employee_id = request.query_params.get("employee")
        employee = Employee.objects.select_related("farm", "pontoon", "pontoon__supervisor", "pontoon__farm").filter(pk=employee_id).first()
        if not employee:
            return Response({"detail": "Trabajador no encontrado."}, status=404)
        if request.user.employee_id and request.user.employee_id != employee.id and not request.user.has_module_perm("logbooks", "edit"):
            return Response({"detail": "Sin permiso para esta ficha."}, status=403)

        logbooks = list(
            Logbook.objects.select_related("pontoon", "author", "worker", "pontoon__farm", "pontoon__supervisor")
            .prefetch_related("participants", "attachments", "history")
            .filter(Q(worker=employee) | Q(author=employee) | Q(participants=employee))
            .distinct()
        )
        staff_rows = list(ServiceStaff.objects.select_related("service", "service__farm", "service__pontoon", "service__work_order", "employee").filter(employee=employee))
        service_ids = {row.service_id for row in staff_rows}
        service_ids.update(ServiceTransport.objects.filter(employee=employee).values_list("service_id", flat=True))
        services = list(
            ServiceLog.objects.select_related("farm", "pontoon", "work_order")
            .prefetch_related("staff", "transports", "others", "attachments")
            .filter(pk__in=service_ids)
        )
        orders = WorkOrder.objects.select_related("pontoon", "supervisor").prefetch_related("workers", "progress").filter(Q(workers=employee) | Q(supervisor=employee)).distinct()
        pontoon = employee.pontoon
        supervisor = pontoon.supervisor if pontoon else None

        activities = []
        observations = []
        participants = []
        attachments = []
        history = []

        for book in logbooks:
            activities.append({
                "kind": "bitacora",
                "code": book.code,
                "date": book.recorded_at,
                "shift": "",
                "title": book.title or book.work_done,
                "detail": book.work_done,
                "pontoon_name": book.pontoon.name if book.pontoon_id else "",
                "farm_name": book.pontoon.farm.name if book.pontoon_id else "",
            })
            if book.observations:
                observations.append({"code": book.code, "date": book.recorded_at, "kind": "Observaciones", "detail": book.observations})
            if book.incidents:
                observations.append({"code": book.code, "date": book.recorded_at, "kind": "Incidentes", "detail": book.incidents})
            for person in book.participants.all():
                participants.append({"code": book.code, "name": person.full_name, "rut": person.rut, "role": "Participante"})
            if book.author_id:
                participants.append({"code": book.code, "name": book.author.full_name, "rut": book.author.rut, "role": "Autor"})
            for item in book.attachments.all():
                attachments.append({"code": item.code, "source": book.code, "title": item.file.name.split("/")[-1], "file": item.file.url, "uploaded_at": item.uploaded_at})
            for item in book.history.all():
                history.append({"code": book.code, "summary": item.summary, "created_at": item.created_at})

        for service in services:
            staff = next((row for row in service.staff.all() if row.employee_id == employee.id), None)
            activities.append({
                "kind": "servicio",
                "code": service.code,
                "date": staff.check_in if staff else service.created_at,
                "shift": f"{staff.check_in or ''} / {staff.check_out or ''}".strip(" /") if staff else service.date_label,
                "title": service.center_client_job,
                "detail": service.job_detail or service.center_client_job,
                "date_label": service.date_label,
                "check_in": staff.check_in if staff else None,
                "check_out": staff.check_out if staff else None,
                "pontoon_name": service.pontoon.name if service.pontoon_id else "",
                "farm_name": service.farm.name if service.farm_id else "",
                "work_order_code": service.work_order.code if service.work_order_id else "",
                "meal_allowance": service.meal_allowance,
                "meal_price": service.meal_price,
                "job_price": service.job_price,
                "others_price": service.others_price,
                "staff_summary": service.staff_summary,
                "lodging": staff.lodging if staff else "",
                "lodging_price": staff.lodging_price if staff else None,
                "people_count": staff.people_count if staff else None,
                "days": staff.days if staff else None,
                "days_total": staff.days_total if staff else None,
                "transports": ServiceTransportSerializer(service.transports.all(), many=True).data,
                "others": ServiceOtherSerializer(service.others.all(), many=True).data,
            })
            if service.notes:
                observations.append({"code": service.code, "date": service.created_at, "kind": "Observaciones", "detail": service.notes})
            if staff and staff.lodging:
                observations.append({"code": service.code, "date": staff.check_in, "kind": "Pensión", "detail": staff.lodging})
            for row in service.staff.all():
                participants.append({
                    "code": service.code,
                    "name": row.employee.full_name if row.employee_id else row.personal_name,
                    "rut": row.employee.rut if row.employee_id else "",
                    "role": "Personal",
                })
            for item in service.attachments.all():
                attachments.append({"code": item.code, "source": service.code, "title": item.title or item.file.name.split("/")[-1], "file": item.file.url, "uploaded_at": item.uploaded_at})
            history.append({"code": service.code, "summary": "Bitácora de servicios registrada", "created_at": service.created_at})
            if service.updated_at and abs((service.updated_at - service.created_at).total_seconds()) > 2:
                history.append({"code": service.code, "summary": "Bitácora de servicios actualizada", "created_at": service.updated_at})

        for order in orders:
            activities.append({
                "kind": "orden",
                "code": order.code,
                "date": order.start_date,
                "shift": "",
                "title": order.title,
                "detail": order.description,
                "pontoon_name": order.pontoon.name if order.pontoon_id else "",
                "status": order.status,
            })
            if order.supervisor_notes:
                observations.append({"code": order.code, "date": order.updated_at, "kind": "Notas del supervisor", "detail": order.supervisor_notes})

        activities.sort(key=lambda item: str(item.get("date") or ""), reverse=True)
        history.sort(key=lambda item: str(item.get("created_at") or ""), reverse=True)

        return Response({
            "employee": EmployeeSerializer(employee).data,
            "labor": {
                "farm_name": employee.farm.name if employee.farm_id else (pontoon.farm.name if pontoon else ""),
                "pontoon_name": pontoon.name if pontoon else "",
                "pontoon_code": pontoon.code if pontoon else "",
                "supervisor_name": supervisor.full_name if supervisor else "",
                "work_orders": WorkOrderSerializer(orders, many=True).data,
            },
            "activities": activities,
            "observations": observations,
            "participants": participants,
            "attachments": attachments,
            "history": history,
            "logbooks": LogbookSerializer(logbooks, many=True).data,
            "services": ServiceLogSerializer(services, many=True).data,
        })


class LogbookAttachmentViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = LogbookAttachment.objects.all()
    serializer_class = LogbookAttachmentSerializer
    permission_classes = [HasModulePermission]
    module = "logbooks"


class ServiceLogViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = ServiceLog.objects.select_related("farm", "pontoon", "work_order").prefetch_related("staff", "staff__employee", "transports", "others", "attachments").all()
    serializer_class = ServiceLogSerializer
    permission_classes = [HasModulePermission]
    module = "logbooks"

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        worker_id = self.request.query_params.get("worker")
        if user.has_module_perm("logbooks", "edit") or user.has_module_perm("logbooks", "approve") or user.has_module_perm("hr", "view"):
            if worker_id:
                qs = qs.filter(staff__employee_id=worker_id, staff__is_deleted=False).distinct()
            return qs
        if user.employee_id:
            return qs.filter(staff__employee_id=user.employee_id, staff__is_deleted=False).distinct()
        return qs.none()


class ServiceStaffViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = ServiceStaff.objects.select_related("service", "employee").all()
    serializer_class = ServiceStaffSerializer
    permission_classes = [HasModulePermission]
    module = "logbooks"

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if user.has_module_perm("logbooks", "edit") or user.has_module_perm("logbooks", "approve") or user.has_module_perm("hr", "view"):
            return qs
        if user.employee_id:
            return qs.filter(employee_id=user.employee_id)
        return qs.none()

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        staff = self.get_object()
        user = request.user
        can_manage = user.has_module_perm("logbooks", "edit") or user.has_module_perm("logbooks", "approve")
        if not can_manage and user.employee_id != staff.employee_id:
            return Response({"detail": "Solo el trabajador asignado o un administrador puede registrar el cumplimiento."}, status=403)
        completed_at = request.data.get("completed_at") or timezone.localdate()
        staff.completed_at = completed_at
        staff.check_out = staff.check_out or completed_at
        staff.status = Logbook.Status.REVIEW
        if request.data.get("observations"):
            staff.notes = str(request.data.get("observations"))
        staff.updated_by = user
        staff.save()
        write_audit(user, "logbooks", "edit", f"Cumplimiento registrado en {staff.code}", staff)
        return Response(ServiceStaffSerializer(staff).data)

    @action(detail=True, methods=["post"])
    def participation(self, request, pk=None):
        staff = self.get_object()
        user = request.user
        can_manage = user.has_module_perm("logbooks", "edit") or user.has_module_perm("logbooks", "approve")
        if not can_manage and user.employee_id != staff.employee_id:
            return Response({"detail": "Solo puedes actualizar tu propia participación."}, status=403)
        for field in ("status", "notes", "check_in", "check_out", "completed_at", "lodging"):
            if field in request.data:
                value = request.data.get(field)
                setattr(staff, field, value if value not in ("", None) or field in {"notes", "lodging"} else None)
        staff.updated_by = user
        staff.save()
        write_audit(user, "logbooks", "edit", f"Participación actualizada en {staff.code}", staff)
        return Response(ServiceStaffSerializer(staff).data)


class ServiceTransportViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = ServiceTransport.objects.select_related("service", "employee").all()
    serializer_class = ServiceTransportSerializer
    permission_classes = [HasModulePermission]
    module = "logbooks"


class ServiceOtherViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = ServiceOther.objects.select_related("service", "product").all()
    serializer_class = ServiceOtherSerializer
    permission_classes = [HasModulePermission]
    module = "logbooks"


class ServiceAttachmentViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = ServiceAttachment.objects.all()
    serializer_class = ServiceAttachmentSerializer
    permission_classes = [HasModulePermission]
    module = "logbooks"
