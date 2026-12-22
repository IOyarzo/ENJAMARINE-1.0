from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.utils import timezone

from .modules import ACTIONS, MODULES, all_permissions, sanitize_permissions


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email, password, **extra):
        if not email:
            raise ValueError("El correo es obligatorio")
        email = self.normalize_email(email)
        user = self.model(email=email, username=email, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra):
        extra.setdefault("is_staff", False)
        extra.setdefault("is_superuser", False)
        return self._create_user(email, password, **extra)

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("is_active", True)
        return self._create_user(email, password, **extra)


class RecordSequence(models.Model):
    key = models.CharField(max_length=60, unique=True)
    prefix = models.CharField(max_length=8)
    padding = models.PositiveSmallIntegerField(default=6)
    last_value = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["key"]

    def __str__(self):
        return f"{self.prefix}-{self.last_value:0{self.padding}d}"


class Role(models.Model):
    code = models.SlugField(unique=True)
    name = models.CharField(max_length=120)
    is_admin = models.BooleanField(default=False)
    permissions = models.JSONField(default=dict)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class User(AbstractUser):
    CODE_KEY = "users"
    CODE_PREFIX = "USR"

    class AccountType(models.TextChoices):
        ADMIN = "admin", "Usuario administrador"
        STANDARD = "standard", "Usuario estándar"

    code = models.CharField(max_length=24, unique=True, null=True, blank=True)
    email = models.EmailField(unique=True)
    rut = models.CharField(max_length=16, unique=True, null=True, blank=True)
    personal_email = models.EmailField(blank=True)
    account_type = models.CharField(max_length=20, choices=AccountType.choices, default=AccountType.STANDARD)
    permissions = models.JSONField(null=True, blank=True)
    role = models.ForeignKey(Role, null=True, blank=True, on_delete=models.PROTECT, related_name="users")
    employee = models.OneToOneField(
        "workforce.Employee",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="account",
    )
    failed_logins = models.PositiveSmallIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    must_set_password = models.BooleanField(default=False)
    last_seen_at = models.DateTimeField(null=True, blank=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []
    objects = UserManager()

    class Meta:
        ordering = ["code", "id"]

    def is_locked(self):
        return bool(self.locked_until and self.locked_until > timezone.now())

    def module_permissions(self):
        if self.permissions is not None:
            return sanitize_permissions(self.permissions)
        if self.is_superuser or self.account_type == self.AccountType.ADMIN or (self.role and self.role.is_admin):
            return all_permissions()
        data = dict(self.role.permissions) if self.role else {}
        for grant in self.grants.all():
            current = set(data.get(grant.module, []))
            current.update(grant.actions or [])
            data[grant.module] = sorted(current)
        return sanitize_permissions(data)

    def has_module_perm(self, module, action="view"):
        if not self.is_active or self.is_locked():
            return False
        return action in self.module_permissions().get(module, [])

    def scoped_pontoon_ids(self):
        ids = set()
        unrestricted = self.permissions is None and (
            self.is_superuser or self.account_type == self.AccountType.ADMIN or (self.role and self.role.is_admin)
        )
        if unrestricted:
            return None
        for grant in self.grants.all():
            if grant.pontoon_id:
                ids.add(grant.pontoon_id)
        if self.employee_id and self.employee.pontoon_id:
            ids.add(self.employee.pontoon_id)
        return ids or None

    def save(self, *args, **kwargs):
        if self.rut == "":
            self.rut = None
        elif self.rut:
            from .rut import format_rut, rut_is_valid

            if rut_is_valid(self.rut):
                self.rut = format_rut(self.rut)
        super().save(*args, **kwargs)
        if not self.code:
            from .coding import assign_code

            assign_code(self)


class AccountInvite(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="invites")
    token = models.CharField(max_length=80, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def is_valid(self):
        return self.used_at is None and self.expires_at > timezone.now() and self.user.is_active


class PermissionGrant(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="grants")
    module = models.CharField(max_length=40)
    actions = models.JSONField(default=list)
    farm = models.ForeignKey("operations.Farm", null=True, blank=True, on_delete=models.CASCADE)
    pontoon = models.ForeignKey("operations.Pontoon", null=True, blank=True, on_delete=models.CASCADE)

    class Meta:
        unique_together = ("user", "module", "farm", "pontoon")


class AccessLog(models.Model):
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    email = models.EmailField(blank=True)
    success = models.BooleanField(default=False)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    detail = models.CharField(max_length=180, blank=True)

    class Meta:
        ordering = ["-created_at"]


class AuditLog(models.Model):
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    action = models.CharField(max_length=40)
    module = models.CharField(max_length=40)
    object_type = models.CharField(max_length=80, blank=True)
    object_id = models.CharField(max_length=40, blank=True)
    summary = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class Notification(models.Model):
    class Kind(models.TextChoices):
        CONTRACT = "contract", "Contrato"
        WORK = "work", "Trabajo"
        DELIVERY = "delivery", "Entrega"
        INVENTORY = "inventory", "Inventario"
        ASSIGNMENT = "assignment", "Asignación"
        APPROVAL = "approval", "Aprobación"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    title = models.CharField(max_length=160)
    body = models.CharField(max_length=255, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
