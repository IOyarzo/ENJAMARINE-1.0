from django.db import transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.audit import write_audit
from accounts.notify import notify_employee
from accounts.permissions import HasModulePermission
from workforce.views import AuditMixin, _trace_kwargs

from .models import Delivery, DeliveryItem, Expense, MaterialRequest, MaterialRequestItem, Product, StockMovement, Warehouse
from .serializers import (
    DeliveryItemSerializer,
    DeliverySerializer,
    ExpenseSerializer,
    MaterialRequestItemSerializer,
    MaterialRequestSerializer,
    ProductSerializer,
    StockMovementSerializer,
    WarehouseSerializer,
)


class WarehouseViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Warehouse.objects.all()
    serializer_class = WarehouseSerializer
    permission_classes = [HasModulePermission]
    module = "inventory"


class ProductViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes = [HasModulePermission]
    module = "inventory"

    @action(detail=False, methods=["get"])
    def consumption(self, request):
        rows = []
        for product in self.get_queryset():
            out = product.movements.filter(kind=StockMovement.Kind.OUT).count()
            rows.append({"id": product.id, "name": product.name, "salidas": out, "stock": product.total_stock()})
        return Response(rows)


class StockMovementViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = StockMovement.objects.select_related("product", "warehouse").all()
    serializer_class = StockMovementSerializer
    permission_classes = [HasModulePermission]
    module = "inventory"

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        write_audit(self.request.user, "inventory", "create", f"Movimiento {obj.kind} de {obj.product.name}", obj)


class MaterialRequestViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = MaterialRequest.objects.select_related("requester", "pontoon").prefetch_related("items").all()
    serializer_class = MaterialRequestSerializer
    permission_classes = [HasModulePermission]
    module = "deliveries"


class MaterialRequestItemViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = MaterialRequestItem.objects.all()
    serializer_class = MaterialRequestItemSerializer
    permission_classes = [HasModulePermission]
    module = "deliveries"


def apply_delivery_stock(delivery, user, warehouse_id=None):
    warehouse = Warehouse.objects.filter(pk=warehouse_id).first() if warehouse_id else delivery.warehouse or Warehouse.objects.first()
    if not warehouse:
        return
    for item in delivery.items.select_related("product"):
        quantity = item.quantity_delivered or item.quantity_requested
        if not quantity:
            continue
        note = f"Entrega {delivery.code}"
        if StockMovement.objects.filter(note=note, product=item.product, kind=StockMovement.Kind.OUT).exists():
            continue
        StockMovement.objects.create(
            product=item.product,
            warehouse=warehouse,
            pontoon=delivery.pontoon,
            kind=StockMovement.Kind.OUT,
            quantity=quantity,
            note=note,
            created_by=user,
        )


class DeliveryViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Delivery.objects.select_related("pontoon").prefetch_related("items").all()
    serializer_class = DeliverySerializer
    permission_classes = [HasModulePermission]
    module = "deliveries"

    def perform_update(self, serializer):
        previous = self.get_object().status
        obj = serializer.save(**_trace_kwargs(serializer.instance.__class__, self.request.user))
        write_audit(self.request.user, "deliveries", "edit", f"Entrega actualizada {obj.code}", obj)
        if obj.status == Delivery.Status.RECEIVED and previous != Delivery.Status.RECEIVED:
            if not obj.received_at:
                obj.received_at = timezone.now()
                obj.save(update_fields=["received_at"])
            apply_delivery_stock(obj, self.request.user, self.request.data.get("warehouse"))
            if obj.request_id:
                notify_employee(obj.request.requester_id, "delivery", f"Entrega recepcionada {obj.code}", obj.pontoon.name)

    @action(detail=False, methods=["post"])
    def guided(self, request):
        product_id = request.data.get("product")
        quantity = request.data.get("quantity")
        warehouse_id = request.data.get("warehouse")
        requester_id = request.data.get("requester")
        pontoon_id = request.data.get("pontoon")
        if not all([product_id, quantity, warehouse_id, requester_id, pontoon_id]):
            return Response({"detail": "Completa producto, cantidad, bodega, solicitante y pontón."}, status=status.HTTP_400_BAD_REQUEST)
        product = Product.objects.filter(pk=product_id).first()
        warehouse = Warehouse.objects.filter(pk=warehouse_id).first()
        if not product or not warehouse:
            return Response({"detail": "El producto o la bodega no existen."}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            material_request = MaterialRequest.objects.create(
                requester_id=requester_id,
                pontoon_id=pontoon_id,
                status=MaterialRequest.Status.APPROVED,
                notes=request.data.get("notes") or "",
                created_by=request.user,
            )
            MaterialRequestItem.objects.create(request=material_request, product=product, quantity=quantity)
            delivery = Delivery.objects.create(
                request=material_request,
                warehouse=warehouse,
                pontoon_id=pontoon_id,
                delivered_by_id=request.data.get("delivered_by") or None,
                status=Delivery.Status.DISPATCHED,
                delivered_at=timezone.now(),
                notes=request.data.get("notes") or "",
                created_by=request.user,
            )
            DeliveryItem.objects.create(
                delivery=delivery,
                product=product,
                quantity_requested=quantity,
                quantity_delivered=quantity,
            )
        write_audit(request.user, "deliveries", "create", f"Entrega guiada {delivery.code}", delivery)
        notify_employee(requester_id, "delivery", f"Entrega despachada {delivery.code}", product.name)
        payload = DeliverySerializer(delivery, context={"request": request}).data
        payload["warehouse"] = warehouse.id
        return Response(payload, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        delivery = self.get_object()
        delivery.status = Delivery.Status.RECEIVED
        delivery.received_at = timezone.now()
        if request.data.get("received_by"):
            delivery.received_by_id = request.data.get("received_by")
        delivery.save()
        apply_delivery_stock(delivery, request.user, request.data.get("warehouse"))
        if delivery.request_id:
            delivery.request.status = MaterialRequest.Status.DELIVERED
            delivery.request.save(update_fields=["status"])
            notify_employee(delivery.request.requester_id, "delivery", f"Entrega recepcionada {delivery.code}", delivery.pontoon.name)
        write_audit(request.user, "deliveries", "edit", f"Entrega recepcionada {delivery.code}", delivery)
        return Response(DeliverySerializer(delivery, context={"request": request}).data)


class ExpenseViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = Expense.objects.select_related("farm", "pontoon", "work_order", "service_log").all()
    serializer_class = ExpenseSerializer
    permission_classes = [HasModulePermission]
    module = "inventory"


class DeliveryItemViewSet(AuditMixin, viewsets.ModelViewSet):
    queryset = DeliveryItem.objects.all()
    serializer_class = DeliveryItemSerializer
    permission_classes = [HasModulePermission]
    module = "deliveries"
