from django.db import models
from django.utils import timezone

from accounts.records import AliveManager, CodedMixin, code_field, trace_created_by, trace_deleted_by, trace_updated_by


class Employee(CodedMixin, models.Model):
    CODE_KEY = "employees"
    CODE_PREFIX = "TRA"

    class Status(models.TextChoices):
        ACTIVE = "active", "Activo"
        LEAVE = "leave", "Licencia"
        SUSPENDED = "suspended", "Suspendido"
        ENDED = "ended", "Desvinculado"

    code = code_field()
    rut = models.CharField(max_length=16, unique=True, null=True, blank=True)
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80, blank=True)
    nationality = models.CharField(max_length=60, blank=True)
    birth_date = models.DateField(null=True, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=30, blank=True)
    address = models.CharField(max_length=180, blank=True)
    city = models.CharField(max_length=80, blank=True)
    position = models.CharField(max_length=120, blank=True)
    category = models.CharField(max_length=120, blank=True)
    position_detail = models.TextField(blank=True)
    sea_experience = models.CharField(max_length=10, blank=True)
    freshwater_experience = models.CharField(max_length=10, blank=True)
    area = models.CharField(max_length=120, blank=True)
    farm = models.ForeignKey("operations.Farm", null=True, blank=True, on_delete=models.SET_NULL, related_name="workers")
    pontoon = models.ForeignKey("operations.Pontoon", null=True, blank=True, on_delete=models.SET_NULL, related_name="workers")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    hired_at = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["last_name", "first_name"]
        base_manager_name = "all_objects"

    def __str__(self):
        return f"{self.first_name} {self.last_name}"

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()

    def save(self, *args, **kwargs):
        if self.rut == "":
            self.rut = None
        super().save(*args, **kwargs)

    def soft_delete(self, user=None):
        self.status = self.Status.ENDED
        super().soft_delete(user)
        self.save(update_fields=["status"])


class EmployeeDocument(CodedMixin, models.Model):
    CODE_KEY = "employee_documents"
    CODE_PREFIX = "DOC"

    code = code_field()
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="documents")
    title = models.CharField(max_length=160)
    category = models.CharField(max_length=80, blank=True)
    file = models.FileField(upload_to="employees/docs/")
    uploaded_at = models.DateTimeField(auto_now_add=True)
    uploaded_by = models.ForeignKey("accounts.User", null=True, on_delete=models.SET_NULL)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class EmploymentHistory(CodedMixin, models.Model):
    CODE_KEY = "employment_history"
    CODE_PREFIX = "HIS"

    code = code_field()
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="history")
    event = models.CharField(max_length=120)
    detail = models.TextField(blank=True)
    happened_at = models.DateField()
    created_by = models.ForeignKey("accounts.User", null=True, on_delete=models.SET_NULL)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class Contract(CodedMixin, models.Model):
    CODE_KEY = "contracts"
    CODE_PREFIX = "CON"

    class Kind(models.TextChoices):
        INDEFINITE = "indefinite", "Indefinido"
        FIXED = "fixed", "Plazo fijo"

    class Status(models.TextChoices):
        DRAFT = "draft", "Borrador"
        PENDING_SIGNATURE = "pending_signature", "Pendiente de firma"
        SIGNED = "signed", "Firmado"
        ACTIVE = "active", "Vigente"
        EXPIRING = "expiring", "Próximo a vencer"
        EXPIRED = "expired", "Vencido"
        ENDED = "ended", "Finalizado"

    class SignStatus(models.TextChoices):
        PENDING = "pending", "Pendiente"
        SIGNED = "signed", "Firmado"
        REJECTED = "rejected", "Rechazado"

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="contracts")
    previous_contract = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="renewals")
    code = code_field()
    version = models.PositiveSmallIntegerField(default=1)
    kind = models.CharField(max_length=20, choices=Kind.choices)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.DRAFT)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    position = models.CharField(max_length=120)
    duties = models.TextField(blank=True)
    workplace = models.CharField(max_length=180, blank=True)
    schedule = models.CharField(max_length=160, blank=True)
    weekly_hours = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    meal_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    salary = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    payment_method = models.CharField(max_length=80, blank=True)
    payment_period = models.CharField(max_length=80, blank=True)
    benefits = models.TextField(blank=True)
    contract_place = models.CharField(max_length=120, blank=True)
    contract_date = models.DateField(null=True, blank=True)
    sign_status = models.CharField(max_length=20, choices=SignStatus.choices, default=SignStatus.PENDING)
    document = models.FileField(upload_to="contracts/", blank=True)
    signed_document = models.FileField(upload_to="contracts/signed/", blank=True)
    signature_provider = models.CharField(max_length=40, blank=True)
    worker_signature = models.ImageField(upload_to="contracts/signatures/", blank=True)
    company_signature = models.ImageField(upload_to="contracts/signatures/", blank=True)
    worker_signed_name = models.CharField(max_length=160, blank=True)
    company_signed_name = models.CharField(max_length=160, blank=True)
    worker_signed_at = models.DateTimeField(null=True, blank=True)
    company_signed_at = models.DateTimeField(null=True, blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["-start_date"]
        base_manager_name = "all_objects"

    def soft_delete(self, user=None):
        for annex in self.annexes.all():
            annex.soft_delete(user)
        for signature in self.signatures.all():
            signature.soft_delete(user)
        super().soft_delete(user)


class ContractSignature(CodedMixin, models.Model):
    CODE_KEY = "contract_signatures"
    CODE_PREFIX = "FIR"

    class Party(models.TextChoices):
        WORKER = "worker", "Trabajador"
        COMPANY = "company", "Empresa"

    class Method(models.TextChoices):
        INTERNAL = "internal_canvas", "Constancia interna"
        PROVIDER = "electronic_provider", "Firma electrónica del prestador"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        SENT = "sent", "Enviada"
        SIGNED = "signed", "Firmada"
        REJECTED = "rejected", "Rechazada"
        FAILED = "failed", "No enviada"

    code = code_field()
    contract = models.ForeignKey(Contract, on_delete=models.CASCADE, related_name="signatures")
    annex = models.ForeignKey("ContractAnnex", null=True, blank=True, on_delete=models.CASCADE, related_name="signatures")
    party = models.CharField(max_length=20, choices=Party.choices)
    signer_name = models.CharField(max_length=160, blank=True)
    signer_email = models.EmailField(blank=True)
    signer_rut = models.CharField(max_length=16, blank=True)
    method = models.CharField(max_length=32, choices=Method.choices, default=Method.PROVIDER)
    provider = models.CharField(max_length=40, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    provider_reference = models.CharField(max_length=120, blank=True)
    notes = models.TextField(blank=True)
    requested_at = models.DateTimeField(default=timezone.now)
    signed_at = models.DateTimeField(null=True, blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["-requested_at"]
        base_manager_name = "all_objects"


class ContractAnnex(CodedMixin, models.Model):
    CODE_KEY = "contract_annexes"
    CODE_PREFIX = "ANX"

    code = code_field()
    contract = models.ForeignKey(Contract, on_delete=models.CASCADE, related_name="annexes")
    title = models.CharField(max_length=160)
    start_date = models.DateField(null=True, blank=True)
    detail = models.TextField(blank=True)
    sign_status = models.CharField(max_length=20, choices=Contract.SignStatus.choices, default=Contract.SignStatus.PENDING)
    document = models.FileField(upload_to="contracts/annexes/", blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(default=timezone.now)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class CompanyProfile(models.Model):
    legal_name = models.CharField(max_length=180, default="Inversiones Enjamarine SpA")
    rut = models.CharField(max_length=16, blank=True)
    address = models.CharField(max_length=180, blank=True)
    city = models.CharField(max_length=80, default="Puerto Montt")
    email = models.EmailField(blank=True, default="contacto@enjamarine.com")
    representative_name = models.CharField(max_length=160, default="Enrique Muñoz")
    representative_rut = models.CharField(max_length=16, blank=True)
    representative_role = models.CharField(max_length=120, default="Representante legal")

    def __str__(self):
        return self.legal_name

    @classmethod
    def current(cls):
        profile, _ = cls.objects.get_or_create(pk=1)
        return profile


class PayrollPeriod(CodedMixin, models.Model):
    CODE_KEY = "payroll_periods"
    CODE_PREFIX = "PER"

    class Status(models.TextChoices):
        OPEN = "open", "Abierto"
        CALCULATED = "calculated", "Calculado"
        CLOSED = "closed", "Cerrado"

    code = code_field()
    name = models.CharField(max_length=80)
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(default=timezone.now)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["-start_date"]
        base_manager_name = "all_objects"


class Payslip(CodedMixin, models.Model):
    CODE_KEY = "payslips"
    CODE_PREFIX = "LIQ"

    code = code_field()
    period = models.ForeignKey(PayrollPeriod, on_delete=models.CASCADE, related_name="payslips")
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="payslips")
    base_salary = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    allowances = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    overtime_hours = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    overtime_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    pension = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    health = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    other_deductions = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    net_pay = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    notes = models.TextField(blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(default=timezone.now)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["employee__last_name"]
        base_manager_name = "all_objects"
        constraints = [
            models.UniqueConstraint(
                fields=["period", "employee"],
                condition=models.Q(is_deleted=False),
                name="unique_active_payslip_period_employee",
            )
        ]

    def compute_net(self):
        earnings = self.base_salary + self.allowances + self.overtime_amount
        deductions = self.pension + self.health + self.other_deductions
        self.net_pay = earnings - deductions
        return self.net_pay
