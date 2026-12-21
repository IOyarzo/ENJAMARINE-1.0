from django.db import models
from django.db.models import Sum
from django.utils import timezone

from accounts.records import AliveManager, CodedMixin, code_field, trace_created_by, trace_deleted_by, trace_updated_by


class Warehouse(CodedMixin, models.Model):
    CODE_KEY = "warehouses"
    CODE_PREFIX = "BOD"

    code = code_field()
    name = models.CharField(max_length=120)
    location = models.CharField(max_length=160, blank=True)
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


class Product(CodedMixin, models.Model):
    CODE_KEY = "products"
    CODE_PREFIX = "INV"

    code = code_field()
    sku = models.CharField(max_length=40, unique=True, null=True, blank=True)
    name = models.CharField(max_length=160)
    category = models.CharField(max_length=80, blank=True)
    unit = models.CharField(max_length=30, default="unidad")
    min_stock = models.DecimalField(max_digits=12, decimal_places=2, default=0)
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
        if self.sku == "":
            self.sku = None
        super().save(*args, **kwargs)
        if not self.sku:
            self.sku = self.code
            super().save(update_fields=["sku"])

    def soft_delete(self, user=None):
        self.is_active = False
        super().soft_delete(user)
        self.save(update_fields=["is_active"])

    def total_stock(self):
        inbound = self.movements.filter(kind=StockMovement.Kind.IN).aggregate(total=Sum("quantity"))["total"] or 0
        outbound = self.movements.filter(kind=StockMovement.Kind.OUT).aggregate(total=Sum("quantity"))["total"] or 0
        return inbound - outbound


class StockMovement(CodedMixin, models.Model):
    CODE_KEY = "stock_movements"
    CODE_PREFIX = "MOV"

    class Kind(models.TextChoices):
        IN = "in", "Ingreso"
        OUT = "out", "Salida"
        TRANSFER = "transfer", "Traslado"

    code = code_field()
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="movements")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.CASCADE, related_name="movements")
    destination = models.ForeignKey(Warehouse, null=True, blank=True, on_delete=models.SET_NULL, related_name="incoming_transfers")
    pontoon = models.ForeignKey("operations.Pontoon", null=True, blank=True, on_delete=models.SET_NULL)
    kind = models.CharField(max_length=20, choices=Kind.choices)
    quantity = models.DecimalField(max_digits=12, decimal_places=2)
    note = models.CharField(max_length=180, blank=True)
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


class MaterialRequest(CodedMixin, models.Model):
    CODE_KEY = "material_requests"
    CODE_PREFIX = "SOL"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        APPROVED = "approved", "Aprobada"
        REJECTED = "rejected", "Rechazada"
        DELIVERED = "delivered", "Entregada"

    code = code_field()
    requester = models.ForeignKey("workforce.Employee", on_delete=models.CASCADE, related_name="material_requests")
    pontoon = models.ForeignKey("operations.Pontoon", on_delete=models.CASCADE, related_name="material_requests")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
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
        ordering = ["-created_at"]
        base_manager_name = "all_objects"


class MaterialRequestItem(models.Model):
    request = models.ForeignKey(MaterialRequest, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    quantity = models.DecimalField(max_digits=12, decimal_places=2)


class Delivery(CodedMixin, models.Model):
    CODE_KEY = "deliveries"
    CODE_PREFIX = "ENT"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        DISPATCHED = "dispatched", "Despachada"
        RECEIVED = "received", "Recepcionada"

    code = code_field()
    request = models.ForeignKey(MaterialRequest, null=True, blank=True, on_delete=models.SET_NULL, related_name="deliveries")
    warehouse = models.ForeignKey(Warehouse, null=True, blank=True, on_delete=models.SET_NULL, related_name="deliveries")
    pontoon = models.ForeignKey("operations.Pontoon", on_delete=models.CASCADE, related_name="deliveries")
    delivered_by = models.ForeignKey(
        "workforce.Employee",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="deliveries_made",
    )
    received_by = models.ForeignKey(
        "workforce.Employee",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="deliveries_received",
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    delivered_at = models.DateTimeField(null=True, blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    receipt = models.FileField(upload_to="deliveries/", blank=True)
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
        ordering = ["-created_at"]
        base_manager_name = "all_objects"


class Expense(CodedMixin, models.Model):
    CODE_KEY = "expenses"
    CODE_PREFIX = "GAS"

    code = code_field()
    month_label = models.CharField(max_length=40, blank=True)
    date = models.DateField(null=True, blank=True)
    supplier = models.CharField(max_length=180, blank=True)
    invoice_number = models.CharField(max_length=40, blank=True)
    receipt_number = models.CharField(max_length=40, blank=True)
    detail = models.CharField(max_length=220, blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    partner_card = models.CharField(max_length=80, blank=True)
    farm = models.ForeignKey("operations.Farm", null=True, blank=True, on_delete=models.SET_NULL, related_name="expenses")
    pontoon = models.ForeignKey("operations.Pontoon", null=True, blank=True, on_delete=models.SET_NULL, related_name="expenses")
    work_order = models.ForeignKey("operations.WorkOrder", null=True, blank=True, on_delete=models.SET_NULL, related_name="expenses")
    service_log = models.ForeignKey("operations.ServiceLog", null=True, blank=True, on_delete=models.SET_NULL, related_name="expenses")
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
        ordering = ["-date", "-created_at"]
        base_manager_name = "all_objects"


class DeliveryItem(models.Model):
    delivery = models.ForeignKey(Delivery, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    quantity_requested = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    quantity_delivered = models.DecimalField(max_digits=12, decimal_places=2, default=0)
