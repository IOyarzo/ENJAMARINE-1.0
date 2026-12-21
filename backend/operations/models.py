from django.db import models
from django.utils import timezone

from accounts.records import AliveManager, CodedMixin, code_field, trace_created_by, trace_deleted_by, trace_updated_by


class Farm(CodedMixin, models.Model):
    CODE_KEY = "farms"
    CODE_PREFIX = "CEN"

    code = code_field()
    name = models.CharField(max_length=140)
    operational_code = models.CharField(max_length=40, unique=True, null=True, blank=True)
    location = models.CharField(max_length=160, blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["name"]
        base_manager_name = "all_objects"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if self.operational_code == "":
            self.operational_code = None
        super().save(*args, **kwargs)

    def soft_delete(self, user=None):
        self.is_active = False
        super().soft_delete(user)
        self.save(update_fields=["is_active"])


class Pontoon(CodedMixin, models.Model):
    CODE_KEY = "pontoons"
    CODE_PREFIX = "PON"

    class Status(models.TextChoices):
        OPERATIONAL = "operational", "Operativo"
        MAINTENANCE = "maintenance", "Mantención"
        STOPPED = "stopped", "Detenido"

    farm = models.ForeignKey(Farm, on_delete=models.CASCADE, related_name="pontoons")
    code = code_field()
    name = models.CharField(max_length=140)
    operational_code = models.CharField(max_length=40, unique=True, null=True, blank=True)
    supervisor = models.ForeignKey(
        "workforce.Employee",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="supervised_pontoons",
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPERATIONAL)
    notes = models.TextField(blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["name"]
        base_manager_name = "all_objects"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if self.operational_code == "":
            self.operational_code = None
        super().save(*args, **kwargs)


class PontoonDocument(CodedMixin, models.Model):
    CODE_KEY = "pontoon_documents"
    CODE_PREFIX = "PDO"

    code = code_field()
    pontoon = models.ForeignKey(Pontoon, on_delete=models.CASCADE, related_name="documents")
    title = models.CharField(max_length=160)
    file = models.FileField(upload_to="pontoons/docs/")
    uploaded_at = models.DateTimeField(auto_now_add=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class WorkOrder(CodedMixin, models.Model):
    CODE_KEY = "work_orders"
    CODE_PREFIX = "OT"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        ASSIGNED = "assigned", "Asignado"
        IN_PROGRESS = "in_progress", "En ejecución"
        REVIEW = "review", "En revisión"
        OBSERVED = "observed", "Observado"
        APPROVED = "approved", "Aprobado"
        DONE = "done", "Finalizado"

    class Priority(models.TextChoices):
        LOW = "low", "Baja"
        MEDIUM = "medium", "Media"
        HIGH = "high", "Alta"
        URGENT = "urgent", "Urgente"

    code = code_field()
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)
    pontoon = models.ForeignKey(Pontoon, on_delete=models.CASCADE, related_name="work_orders")
    supervisor = models.ForeignKey(
        "workforce.Employee",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="supervised_orders",
    )
    workers = models.ManyToManyField("workforce.Employee", blank=True, related_name="assigned_orders")
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    priority = models.CharField(max_length=20, choices=Priority.choices, default=Priority.MEDIUM)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    supervisor_notes = models.TextField(blank=True)
    created_by = models.ForeignKey("accounts.User", null=True, on_delete=models.SET_NULL)
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(default=timezone.now)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["-created_at"]
        base_manager_name = "all_objects"


class WorkProgress(CodedMixin, models.Model):
    CODE_KEY = "work_progress"
    CODE_PREFIX = "AVN"

    code = code_field()
    work_order = models.ForeignKey(WorkOrder, on_delete=models.CASCADE, related_name="progress")
    detail = models.TextField()
    percent = models.PositiveSmallIntegerField(default=0)
    created_by = models.ForeignKey("accounts.User", null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class WorkAttachment(CodedMixin, models.Model):
    CODE_KEY = "work_attachments"
    CODE_PREFIX = "WOA"

    code = code_field()
    work_order = models.ForeignKey(WorkOrder, on_delete=models.CASCADE, related_name="attachments")
    file = models.FileField(upload_to="work-orders/")
    uploaded_at = models.DateTimeField(auto_now_add=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class Logbook(CodedMixin, models.Model):
    CODE_KEY = "logbooks"
    CODE_PREFIX = "BIT"

    class Status(models.TextChoices):
        PENDING = "pending", "Por realizar"
        IN_PROGRESS = "in_progress", "En ejecución"
        DONE = "done", "Finalizado"
        REVIEW = "review", "En revisión"
        OBSERVED = "observed", "Observado"

    code = code_field()
    pontoon = models.ForeignKey(Pontoon, on_delete=models.CASCADE, related_name="logbooks")
    worker = models.ForeignKey(
        "workforce.Employee",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="assigned_logbooks",
    )
    author = models.ForeignKey("workforce.Employee", null=True, on_delete=models.SET_NULL, related_name="logbooks")
    supervisor = models.ForeignKey(
        "workforce.Employee",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="supervised_logbooks",
    )
    participants = models.ManyToManyField("workforce.Employee", blank=True, related_name="logbook_participations")
    title = models.CharField(max_length=180, blank=True)
    work_done = models.TextField()
    observations = models.TextField(blank=True)
    incidents = models.TextField(blank=True)
    assigned_at = models.DateField(null=True, blank=True)
    scheduled_at = models.DateField(null=True, blank=True)
    completed_at = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    recorded_at = models.DateTimeField()
    created_by = models.ForeignKey("accounts.User", null=True, on_delete=models.SET_NULL)
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(default=timezone.now)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["-recorded_at"]
        base_manager_name = "all_objects"

    def save(self, *args, **kwargs):
        if self.worker_id and not self.author_id:
            self.author_id = self.worker_id
        if not self.worker_id and self.author_id:
            self.worker_id = self.author_id
        super().save(*args, **kwargs)


class LogbookMember(CodedMixin, models.Model):
    CODE_KEY = "logbook_members"
    CODE_PREFIX = "LBM"

    logbook = models.ForeignKey(Logbook, on_delete=models.CASCADE, related_name="members")
    employee = models.ForeignKey("workforce.Employee", on_delete=models.PROTECT, related_name="logbook_memberships")
    code = code_field()
    status = models.CharField(max_length=20, choices=Logbook.Status.choices, default=Logbook.Status.PENDING)
    observations = models.TextField(blank=True)
    check_in = models.DateField(null=True, blank=True)
    check_out = models.DateField(null=True, blank=True)
    completed_at = models.DateField(null=True, blank=True)
    lodging = models.CharField(max_length=220, blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["id"]
        base_manager_name = "all_objects"
        constraints = [
            models.UniqueConstraint(fields=["logbook", "employee"], name="uniq_logbook_member_employee"),
        ]


class LogbookAttachment(CodedMixin, models.Model):
    CODE_KEY = "logbook_attachments"
    CODE_PREFIX = "LGA"

    code = code_field()
    logbook = models.ForeignKey(Logbook, on_delete=models.CASCADE, related_name="attachments")
    file = models.FileField(upload_to="logbooks/")
    uploaded_at = models.DateTimeField(auto_now_add=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class ServiceLog(CodedMixin, models.Model):
    CODE_KEY = "service_logs"
    CODE_PREFIX = "SER"

    code = code_field()
    date_label = models.CharField(max_length=80, blank=True)
    center_client_job = models.CharField(max_length=220)
    farm = models.ForeignKey(Farm, null=True, blank=True, on_delete=models.SET_NULL, related_name="service_logs")
    pontoon = models.ForeignKey(Pontoon, null=True, blank=True, on_delete=models.SET_NULL, related_name="service_logs")
    work_order = models.ForeignKey(WorkOrder, null=True, blank=True, on_delete=models.SET_NULL, related_name="service_logs")
    meal_allowance = models.CharField(max_length=220, blank=True)
    meal_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    job_detail = models.TextField(blank=True)
    job_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    others_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    staff_summary = models.CharField(max_length=80, blank=True)
    notes = models.TextField(blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["-created_at"]
        base_manager_name = "all_objects"


class ServiceStaff(CodedMixin, models.Model):
    CODE_KEY = "service_staff"
    CODE_PREFIX = "SPE"

    code = code_field()
    service = models.ForeignKey(ServiceLog, on_delete=models.CASCADE, related_name="staff")
    employee = models.ForeignKey("workforce.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="service_assignments")
    personal_name = models.CharField(max_length=160)
    check_in = models.DateField(null=True, blank=True)
    check_out = models.DateField(null=True, blank=True)
    lodging = models.CharField(max_length=220, blank=True)
    lodging_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    status = models.CharField(max_length=20, choices=Logbook.Status.choices, default=Logbook.Status.PENDING)
    notes = models.TextField(blank=True)
    completed_at = models.DateField(null=True, blank=True)
    people_count = models.PositiveSmallIntegerField(null=True, blank=True)
    days = models.PositiveSmallIntegerField(null=True, blank=True)
    days_total = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["id"]
        base_manager_name = "all_objects"


class ServiceTransport(CodedMixin, models.Model):
    CODE_KEY = "service_transports"
    CODE_PREFIX = "STR"

    code = code_field()
    service = models.ForeignKey(ServiceLog, on_delete=models.CASCADE, related_name="transports")
    employee = models.ForeignKey("workforce.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="service_transports")
    mobilization = models.CharField(max_length=220)
    price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    outbound = models.PositiveSmallIntegerField(null=True, blank=True)
    inbound = models.PositiveSmallIntegerField(null=True, blank=True)
    total = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["id"]
        base_manager_name = "all_objects"


class ServiceAttachment(CodedMixin, models.Model):
    CODE_KEY = "service_attachments"
    CODE_PREFIX = "SEA"

    code = code_field()
    service = models.ForeignKey(ServiceLog, on_delete=models.CASCADE, related_name="attachments")
    employee = models.ForeignKey("workforce.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="service_attachments")
    title = models.CharField(max_length=160, blank=True)
    file = models.FileField(upload_to="services/")
    uploaded_at = models.DateTimeField(auto_now_add=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        base_manager_name = "all_objects"


class ServiceOther(CodedMixin, models.Model):
    CODE_KEY = "service_others"
    CODE_PREFIX = "SOT"

    code = code_field()
    service = models.ForeignKey(ServiceLog, on_delete=models.CASCADE, related_name="others")
    product = models.ForeignKey("warehouse.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="service_others")
    detail = models.CharField(max_length=220)
    price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    created_by = trace_created_by()
    updated_by = trace_updated_by()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_deleted = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = trace_deleted_by()

    objects = AliveManager()
    all_objects = models.Manager()

    class Meta:
        ordering = ["id"]
        base_manager_name = "all_objects"


class LogbookHistory(models.Model):
    logbook = models.ForeignKey(Logbook, on_delete=models.CASCADE, related_name="history")
    changed_by = models.ForeignKey("accounts.User", null=True, on_delete=models.SET_NULL)
    summary = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
