from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from workforce.models import Employee

from .models import AccessLog, AuditLog, Notification, PermissionGrant, Role, User
from .modules import all_permissions, sanitize_permissions
from .rut import account_email_for_rut, compact_rut, format_rut, rut_is_valid


class RoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Role
        fields = ("id", "code", "name", "is_admin", "permissions")


class UserSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source="role.name", read_only=True)
    role_code = serializers.CharField(source="role.code", read_only=True)
    permissions = serializers.SerializerMethodField()
    custom_permissions = serializers.JSONField(source="permissions", read_only=True)
    employee_name = serializers.SerializerMethodField()
    account_type_label = serializers.CharField(source="get_account_type_display", read_only=True)
    account_status = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "code",
            "email",
            "rut",
            "personal_email",
            "first_name",
            "last_name",
            "is_active",
            "account_type",
            "account_type_label",
            "account_status",
            "role",
            "role_name",
            "role_code",
            "employee",
            "employee_name",
            "must_set_password",
            "last_login",
            "last_seen_at",
            "date_joined",
            "permissions",
            "custom_permissions",
        )
        read_only_fields = ("code", "last_login", "last_seen_at", "date_joined", "permissions", "custom_permissions")

    def get_permissions(self, obj):
        return obj.module_permissions()

    def get_employee_name(self, obj):
        if not obj.employee_id:
            return ""
        return f"{obj.employee.first_name} {obj.employee.last_name}".strip()

    def get_account_status(self, obj):
        if not obj.is_active:
            return "Inactivo"
        if obj.must_set_password:
            return "Pendiente de contraseña"
        return "Activo"


class UserWriteSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, min_length=10)
    permissions = serializers.JSONField(required=False, allow_null=True)
    send_invite = serializers.BooleanField(write_only=True, required=False, default=False)
    full_access = serializers.BooleanField(write_only=True, required=False)
    rut = serializers.CharField(required=False, allow_blank=True, allow_null=True)

    class Meta:
        model = User
        fields = (
            "id",
            "code",
            "email",
            "rut",
            "personal_email",
            "first_name",
            "last_name",
            "is_active",
            "account_type",
            "role",
            "employee",
            "password",
            "must_set_password",
            "permissions",
            "send_invite",
            "full_access",
        )
        read_only_fields = ("code",)
        extra_kwargs = {"email": {"required": False, "allow_blank": True}}

    def validate_permissions(self, value):
        if value is None:
            return None
        return sanitize_permissions(value)

    def validate_personal_email(self, value):
        return str(value or "").strip().lower()

    def validate_password(self, value):
        if value:
            validate_password(value)
        return value

    def _clean_rut(self, value):
        raw = str(value or "").strip()
        if not raw:
            return ""
        if not rut_is_valid(raw):
            raise serializers.ValidationError({"rut": "Ingresa un RUT válido."})
        return format_rut(raw)

    def _rut_taken(self, rut, exclude_user=None, exclude_employee=None):
        compact = compact_rut(rut)
        users = User.objects.exclude(rut__isnull=True).exclude(rut="")
        if exclude_user:
            users = users.exclude(pk=exclude_user.pk)
        if any(compact_rut(item.rut) == compact for item in users):
            return True
        employees = Employee.objects.exclude(rut__isnull=True).exclude(rut="")
        if exclude_employee:
            employees = employees.exclude(pk=exclude_employee.pk)
        return any(compact_rut(item.rut) == compact for item in employees)

    def validate(self, attrs):
        employee = attrs.get("employee", getattr(self.instance, "employee", None) if self.instance else None)
        incoming_rut = attrs.get("rut", serializers.empty)
        if self.instance is None:
            if employee and getattr(employee, "account", None):
                raise serializers.ValidationError({"employee": "Este trabajador ya tiene una cuenta vinculada."})
            employee_rut = format_rut(employee.rut) if employee and employee.rut else ""
            form_rut = self._clean_rut(incoming_rut) if incoming_rut is not serializers.empty else ""
            if employee_rut and form_rut and compact_rut(employee_rut) != compact_rut(form_rut):
                raise serializers.ValidationError({"rut": "El RUT debe coincidir con el de la ficha del trabajador."})
            rut = employee_rut or form_rut
            if not rut:
                raise serializers.ValidationError({"rut": "Indica el RUT de acceso de la cuenta."})
            if self._rut_taken(rut, exclude_employee=employee):
                raise serializers.ValidationError({"rut": "Ya existe una cuenta o ficha con ese RUT."})
            password = str(attrs.get("password") or "")
            if len(password) < 10:
                raise serializers.ValidationError({"password": "La contraseña debe tener al menos 10 caracteres."})
            attrs["rut"] = rut
            attrs["email"] = account_email_for_rut(rut)
            if employee:
                attrs["first_name"] = str(attrs.get("first_name") or employee.first_name or "").strip()
                attrs["last_name"] = str(attrs.get("last_name") or employee.last_name or "").strip()
                attrs["personal_email"] = str(attrs.get("personal_email") or employee.email or "").strip().lower()
            else:
                attrs["personal_email"] = str(attrs.get("personal_email") or "").strip().lower()
            attrs["send_invite"] = False
        elif incoming_rut is not serializers.empty:
            rut = self._clean_rut(incoming_rut)
            if rut and self._rut_taken(rut, exclude_user=self.instance, exclude_employee=employee):
                raise serializers.ValidationError({"rut": "Ya existe una cuenta o ficha con ese RUT."})
            attrs["rut"] = rut or None
        return attrs

    def _apply_access(self, validated_data, instance=None):
        send_invite = validated_data.pop("send_invite", False)
        full_access = validated_data.pop("full_access", None)
        account_type = validated_data.get("account_type", getattr(instance, "account_type", User.AccountType.STANDARD))
        role = validated_data.get("role", getattr(instance, "role", None))
        permissions = validated_data.get("permissions", serializers.empty)

        if role and "account_type" not in validated_data:
            account_type = User.AccountType.ADMIN if role.is_admin else User.AccountType.STANDARD
            validated_data["account_type"] = account_type

        if full_access is True:
            validated_data["permissions"] = None
        elif permissions is serializers.empty:
            if instance is None:
                if role:
                    validated_data["permissions"] = sanitize_permissions(role.permissions)
                elif account_type == User.AccountType.ADMIN:
                    validated_data["permissions"] = None
                else:
                    validated_data["permissions"] = {"dashboard": ["view"]}
        elif permissions is None:
            validated_data["permissions"] = None if account_type == User.AccountType.ADMIN else {"dashboard": ["view"]}
        else:
            validated_data["permissions"] = sanitize_permissions(permissions)
            if account_type == User.AccountType.ADMIN and validated_data["permissions"] == all_permissions():
                validated_data["permissions"] = None

        next_permissions = validated_data.get("permissions", getattr(instance, "permissions", None) if instance else None)
        if account_type == User.AccountType.ADMIN and next_permissions is None:
            validated_data["is_staff"] = True
        elif account_type == User.AccountType.STANDARD:
            validated_data["is_staff"] = False
            if not getattr(instance, "is_superuser", False):
                validated_data["is_superuser"] = False

        return send_invite

    def create(self, validated_data):
        password = validated_data.pop("password", None)
        send_invite = self._apply_access(validated_data)
        user = User(**validated_data)
        user.username = user.email
        user.set_password(password)
        user.must_set_password = False
        user.save()
        if user.employee_id and user.rut and not user.employee.rut:
            user.employee.rut = user.rut
            user.employee.save(update_fields=["rut"])
        user._send_invite = False
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        validated_data.pop("send_invite", None)
        self._apply_access(validated_data, instance)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        instance.username = instance.email
        if password:
            instance.set_password(password)
            instance.must_set_password = False
        instance.save()
        if instance.employee_id and instance.rut and instance.employee.rut != instance.rut:
            if not instance.employee.rut:
                instance.employee.rut = instance.rut
                instance.employee.save(update_fields=["rut"])
        return instance

    def to_representation(self, instance):
        return UserSerializer(instance).data


class PermissionGrantSerializer(serializers.ModelSerializer):
    class Meta:
        model = PermissionGrant
        fields = ("id", "user", "module", "actions", "farm", "pontoon")


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ("id", "kind", "title", "body", "is_read", "created_at")


class AccessLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccessLog
        fields = ("id", "email", "success", "ip_address", "user_agent", "created_at", "detail")


class AuditLogSerializer(serializers.ModelSerializer):
    user_email = serializers.CharField(source="user.email", read_only=True)

    class Meta:
        model = AuditLog
        fields = ("id", "user_email", "action", "module", "object_type", "object_id", "summary", "created_at")
