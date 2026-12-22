from datetime import timedelta

from django.contrib.auth import authenticate
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView

from operations.models import Pontoon, WorkOrder
from warehouse.models import Delivery, Product, StockMovement
from workforce.lifecycle import refresh_contracts
from workforce.models import Contract, ContractSignature, Employee, Payslip

from .audit import write_audit
from .invites import issue_invite
from .mail import invite_destination, smtp_configured
from .models import AccessLog, AccountInvite, AuditLog, Notification, Role, User
from .modules import ACTION_CATALOG, MODULE_CATALOG
from .permissions import HasModulePermission
from .rut import find_user_for_login
from .usernames import next_institutional_username
from .serializers import (
    AccessLogSerializer,
    AuditLogSerializer,
    NotificationSerializer,
    RoleSerializer,
    UserSerializer,
    UserWriteSerializer,
)


def client_ip(request):
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


@api_view(["GET"])
@permission_classes([AllowAny])
def health_view(request):
    return Response({"ok": True, "service": "enjamarine-api"})


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    identifier = str(request.data.get("rut") or request.data.get("email") or request.data.get("username") or "").strip()
    password = str(request.data.get("password", ""))
    user = find_user_for_login(identifier)
    ip = client_ip(request)
    agent = (request.META.get("HTTP_USER_AGENT") or "")[:255]
    log_id = (user.rut or user.email or identifier)[:254] if user else identifier[:254]

    if user and user.is_locked():
        AccessLog.objects.create(user=user, email=user.email, success=False, ip_address=ip, user_agent=agent, detail="cuenta bloqueada")
        return Response({"detail": "La cuenta está bloqueada temporalmente."}, status=status.HTTP_403_FORBIDDEN)

    if user and user.must_set_password:
        AccessLog.objects.create(user=user, email=user.email, success=False, ip_address=ip, user_agent=agent, detail="cuenta pendiente de contraseña")
        return Response({"detail": "La cuenta aún no tiene una contraseña definida. Pide a administración que la asigne."}, status=status.HTTP_403_FORBIDDEN)

    auth_user = authenticate(request, username=user.email, password=password) if user else None
    if not auth_user or not auth_user.is_active:
        if user:
            user.failed_logins += 1
            if user.failed_logins >= 5:
                user.locked_until = timezone.now() + timedelta(minutes=15)
                user.failed_logins = 0
            user.save(update_fields=["failed_logins", "locked_until"])
        AccessLog.objects.create(user=user, email=user.email if user else "", success=False, ip_address=ip, user_agent=agent, detail="credenciales inválidas")
        return Response({"detail": "RUT o contraseña incorrectos."}, status=status.HTTP_401_UNAUTHORIZED)

    auth_user.failed_logins = 0
    auth_user.locked_until = None
    auth_user.save(update_fields=["failed_logins", "locked_until"])
    AccessLog.objects.create(user=auth_user, email=auth_user.email, success=True, ip_address=ip, user_agent=agent, detail=f"inicio de sesión {log_id}")
    refresh = RefreshToken.for_user(auth_user)
    return Response(
        {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": UserSerializer(auth_user).data,
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    token = request.data.get("refresh")
    if token:
        try:
            RefreshToken(token).blacklist()
        except Exception:
            pass
    write_audit(request.user, "users", "logout", "Cierre de sesión")
    return Response({"ok": True})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me_view(request):
    return Response(UserSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_view(request):
    user = request.user
    if not user.has_module_perm("dashboard", "view"):
        return Response({"detail": "Sin permiso para el dashboard."}, status=status.HTTP_403_FORBIDDEN)

    today = timezone.localdate()
    soon = today + timedelta(days=30)
    payload = {
        "profile": user.role.name if user.role else user.get_account_type_display(),
        "cards": {},
        "alerts": [],
    }

    if user.has_module_perm("hr", "view"):
        payload["cards"]["active_workers"] = Employee.objects.filter(status=Employee.Status.ACTIVE).count()
    if user.has_module_perm("users", "view"):
        payload["cards"]["pending_users"] = User.objects.filter(must_set_password=True, is_active=True).count()
    if user.has_module_perm("payroll", "view"):
        payload["cards"]["payslips_count"] = Payslip.objects.count()
        payload["cards"]["payroll_net"] = int(sum((slip.net_pay or 0) for slip in Payslip.objects.all()))
    if user.has_module_perm("contracts", "view"):
        contracts = list(Contract.objects.select_related("employee").all())
        refresh_contracts(contracts)
        payload["cards"]["active_contracts"] = sum(1 for item in contracts if item.status in {Contract.Status.ACTIVE, Contract.Status.EXPIRING})
        payload["cards"]["expiring_contracts"] = sum(1 for item in contracts if item.status == Contract.Status.EXPIRING)
        pending_signatures = ContractSignature.objects.filter(
            contract__is_deleted=False,
            status__in=[ContractSignature.Status.PENDING, ContractSignature.Status.SENT, ContractSignature.Status.FAILED],
        ).count()
        pending_contracts = sum(1 for item in contracts if item.status == Contract.Status.PENDING_SIGNATURE or (item.sign_status == Contract.SignStatus.PENDING and item.status != Contract.Status.DRAFT))
        payload["cards"]["pending_signatures"] = pending_signatures or pending_contracts
        for item in contracts:
            if item.status == Contract.Status.EXPIRING:
                payload["alerts"].append({
                    "id": -item.id,
                    "title": f"Contrato {item.code} próximo a vencer",
                    "body": f"{item.employee.full_name} · término {item.end_date}",
                    "href": f"/personal/{item.employee_id}",
                })
        pending_total = pending_signatures or pending_contracts
        if pending_total:
            payload["alerts"].append({
                "id": -900000,
                "title": "Documentos pendientes de firma",
                "body": f"Hay {pending_total} documento(s) o firma(s) pendiente(s).",
                "href": "/personal",
            })
    if user.has_module_perm("pontoons", "view"):
        payload["cards"]["pontoons_operational"] = Pontoon.objects.filter(status=Pontoon.Status.OPERATIONAL).count()
        payload["cards"]["pontoons_total"] = Pontoon.objects.count()
    if user.has_module_perm("work_orders", "view"):
        jobs = WorkOrder.objects.all()
        if not (user.has_module_perm("work_orders", "approve") or user.has_module_perm("work_orders", "create")) and user.employee_id:
            jobs = jobs.filter(workers=user.employee_id).distinct()
        payload["cards"]["pending_jobs"] = jobs.exclude(status=WorkOrder.Status.DONE).count()
        payload["cards"]["finished_jobs"] = jobs.filter(status=WorkOrder.Status.DONE).count()
        payload["cards"]["jobs_unassigned"] = jobs.filter(status=WorkOrder.Status.PENDING).count()
        payload["cards"]["jobs_in_progress"] = jobs.filter(status=WorkOrder.Status.IN_PROGRESS).count()
        payload["cards"]["jobs_review"] = jobs.filter(status=WorkOrder.Status.REVIEW).count()
    if user.has_module_perm("inventory", "view"):
        payload["cards"]["inventory_movements"] = StockMovement.objects.count()
        low = 0
        for product in Product.objects.all():
            if product.total_stock() <= product.min_stock:
                low += 1
        payload["cards"]["low_stock"] = low
    if user.has_module_perm("deliveries", "view"):
        payload["cards"]["deliveries_done"] = Delivery.objects.filter(status=Delivery.Status.RECEIVED).count()
        payload["cards"]["deliveries_pending"] = Delivery.objects.exclude(status=Delivery.Status.RECEIVED).count()

    notes = NotificationSerializer(Notification.objects.filter(user=user)[:8], many=True).data
    payload["alerts"] = [*payload["alerts"], *notes]
    payload["recent_activity"] = AuditLogSerializer(AuditLog.objects.all()[:8], many=True).data if user.has_module_perm("audit", "view") else []
    return Response(payload)


class RoleViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Role.objects.all()
    serializer_class = RoleSerializer
    permission_classes = [IsAuthenticated, HasModulePermission]
    module = "users"


def _permission_summary(user):
    permissions = user.module_permissions()
    parts = [f"{module}:{','.join(actions)}" for module, actions in permissions.items()]
    return "; ".join(parts) or "sin módulos"


class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.select_related("role", "employee").all()
    permission_classes = [IsAuthenticated, HasModulePermission]
    module = "users"
    search_fields = ("rut", "email", "personal_email", "first_name", "last_name")

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return UserWriteSerializer
        return UserSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        user = serializer.instance
        payload = UserSerializer(user).data
        payload["invite_sent"] = getattr(user, "_invite_sent", False)
        payload["activation_url"] = getattr(user, "_activation_url", "")
        payload["invite_email"] = getattr(user, "_invite_email", "")
        payload["invite_reason"] = getattr(user, "_invite_reason", "")
        return Response(payload, status=status.HTTP_201_CREATED)

    def perform_create(self, serializer):
        user = serializer.save()
        write_audit(self.request.user, "users", "create", f"Usuario creado: {user.code} {user.rut or user.email} ({user.get_account_type_display()})", user)
        write_audit(self.request.user, "users", "permissions", f"Permisos asignados a {user.rut or user.email}: {_permission_summary(user)}", user)

    def perform_update(self, serializer):
        instance = serializer.instance
        snapshot = {
            "account_type": instance.account_type,
            "permissions": instance.permissions,
            "role_id": instance.role_id,
            "is_active": instance.is_active,
            "is_staff": instance.is_staff,
            "is_superuser": instance.is_superuser,
        }
        before = instance.module_permissions()
        before_type = instance.account_type
        user = serializer.save()
        if user.id == self.request.user.id and (
            not user.has_module_perm("users", "view") or not user.has_module_perm("users", "edit")
        ):
            for key, value in snapshot.items():
                setattr(user, key, value)
            user.save()
            from rest_framework.exceptions import ValidationError

            raise ValidationError("No puedes quitarte el acceso a Seguridad y usuarios.")
        write_audit(self.request.user, "users", "edit", f"Usuario actualizado: {user.code} {user.email}", user)
        after = user.module_permissions()
        if before != after or before_type != user.account_type:
            write_audit(
                self.request.user,
                "users",
                "permissions",
                f"Permisos actualizados de {user.email}: {_permission_summary(user)}",
                user,
            )

    def perform_destroy(self, instance):
        if instance.id == self.request.user.id:
            from rest_framework.exceptions import ValidationError

            raise ValidationError("No puedes desactivar tu propia cuenta.")
        instance.is_active = False
        instance.save(update_fields=["is_active"])
        write_audit(self.request.user, "users", "delete", f"Usuario desactivado: {instance.code} {instance.email}", instance)

    @action(detail=True, methods=["post"])
    def unlock(self, request, pk=None):
        user = self.get_object()
        user.locked_until = None
        user.failed_logins = 0
        user.save(update_fields=["locked_until", "failed_logins"])
        write_audit(request.user, "users", "edit", f"Usuario desbloqueado: {user.email}", user)
        return Response(UserSerializer(user).data)

    @action(detail=False, methods=["get"], url_path="institutional-username")
    def institutional_username(self, request):
        employee_id = request.query_params.get("employee")
        first_name = str(request.query_params.get("first_name") or "").strip()
        last_name = str(request.query_params.get("last_name") or "").strip()
        personal_email = ""
        if employee_id:
            employee = Employee.objects.filter(pk=employee_id).first()
            if not employee:
                return Response({"detail": "El trabajador indicado no existe."}, status=status.HTTP_400_BAD_REQUEST)
            first_name = employee.first_name
            last_name = employee.last_name
            personal_email = str(employee.email or "").strip().lower()
            account = getattr(employee, "account", None)
            if account:
                return Response(
                    {
                        "username": account.email,
                        "personal_email": account.personal_email or personal_email,
                        "already_assigned": True,
                        "note": "Este usuario es el acceso al portal. No es una casilla de correo.",
                    }
                )
        try:
            username = next_institutional_username(first_name, last_name)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {
                "username": username,
                "personal_email": personal_email,
                "already_assigned": False,
                "note": "Este usuario es el acceso al portal. No es una casilla de correo.",
            }
        )

    @action(detail=True, methods=["post"])
    def invite(self, request, pk=None):
        user = self.get_object()
        sent, url, destination, reason = issue_invite(user)
        write_audit(
            request.user,
            "users",
            "invite",
            f"Invitación reenviada para {user.email}" + (f" al correo personal {destination}" if destination else ""),
            user,
        )
        return Response(
            {
                "invite_sent": sent,
                "activation_url": url,
                "invite_email": destination,
                "invite_reason": reason,
                "user": UserSerializer(user).data,
            }
        )

    @action(detail=True, methods=["post"], url_path="reset-credentials")
    def reset_credentials(self, request, pk=None):
        user = self.get_object()
        if user.id == request.user.id:
            return Response({"detail": "No puedes restablecer tus propias credenciales desde esta pantalla."}, status=status.HTTP_400_BAD_REQUEST)
        password = str(request.data.get("password", ""))
        if len(password) < 10:
            return Response({"detail": "La contraseña debe tener al menos 10 caracteres."}, status=status.HTTP_400_BAD_REQUEST)
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError as DjangoValidationError

        try:
            validate_password(password, user)
        except DjangoValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(password)
        user.must_set_password = False
        user.save(update_fields=["password", "must_set_password"])
        write_audit(
            request.user,
            "users",
            "reset",
            f"Credenciales restablecidas para {user.rut or user.email}. Se conservan roles y permisos.",
            user,
        )
        return Response({"user": UserSerializer(user).data})


@api_view(["GET"])
@permission_classes([IsAuthenticated, HasModulePermission])
def access_catalog_view(request):
    access_catalog_view.module = "users"
    return Response(
        {
            "account_types": [
                {"key": User.AccountType.ADMIN, "label": "Usuario administrador"},
                {"key": User.AccountType.STANDARD, "label": "Usuario estándar"},
            ],
            "modules": MODULE_CATALOG,
            "actions": ACTION_CATALOG,
            "roles": RoleSerializer(Role.objects.all(), many=True).data,
        }
    )


access_catalog_view.module = "users"


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def mail_status_view(request):
    if not request.user.has_module_perm("users", "view"):
        return Response({"detail": "Sin permiso para ver el estado del correo."}, status=status.HTTP_403_FORBIDDEN)
    return Response({"smtp_configured": smtp_configured()})


@api_view(["GET"])
@permission_classes([AllowAny])
def invite_status_view(request):
    token = str(request.query_params.get("token", "")).strip()
    invite = AccountInvite.objects.select_related("user").filter(token=token).first()
    if not invite or not invite.is_valid():
        return Response({"detail": "El enlace de invitación no es válido o ya venció."}, status=status.HTTP_400_BAD_REQUEST)
    return Response(
        {
            "email": invite.user.email,
            "username": invite.user.email,
            "first_name": invite.user.first_name,
            "account_type": invite.user.account_type,
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def activate_view(request):
    token = str(request.data.get("token", "")).strip()
    password = str(request.data.get("password", ""))
    invite = AccountInvite.objects.select_related("user").filter(token=token).first()
    if not invite or not invite.is_valid():
        return Response({"detail": "El enlace de invitación no es válido o ya venció."}, status=status.HTTP_400_BAD_REQUEST)
    if len(password) < 10:
        return Response({"detail": "La contraseña debe tener al menos 10 caracteres."}, status=status.HTTP_400_BAD_REQUEST)
    user = invite.user
    user.set_password(password)
    user.must_set_password = False
    user.save(update_fields=["password", "must_set_password"])
    invite.used_at = timezone.now()
    invite.save(update_fields=["used_at"])
    write_audit(user, "users", "activate", f"Cuenta activada: {user.email}", user)
    return Response({"ok": True, "email": user.email})


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        note = self.get_object()
        note.is_read = True
        note.save(update_fields=["is_read"])
        return Response(NotificationSerializer(note).data)


class AccessLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AccessLog.objects.all()
    serializer_class = AccessLogSerializer
    permission_classes = [IsAuthenticated, HasModulePermission]
    module = "audit"


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.select_related("user").all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsAuthenticated, HasModulePermission]
    module = "audit"


class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]
