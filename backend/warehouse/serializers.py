from rest_framework import serializers

from workforce.serializers import TraceSerializerMixin

from .models import Delivery, DeliveryItem, Expense, MaterialRequest, MaterialRequestItem, Product, StockMovement, Warehouse


class WarehouseSerializer(TraceSerializerMixin):
    class Meta:
        model = Warehouse
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class ProductSerializer(TraceSerializerMixin):
    stock = serializers.SerializerMethodField()
    low_stock = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")

    def get_stock(self, obj):
        return obj.total_stock()

    def get_low_stock(self, obj):
        return obj.total_stock() <= obj.min_stock


class StockMovementSerializer(TraceSerializerMixin):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_code = serializers.CharField(source="product.code", read_only=True)
    warehouse_name = serializers.CharField(source="warehouse.name", read_only=True)
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)

    class Meta:
        model = StockMovement
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class MaterialRequestItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta:
        model = MaterialRequestItem
        fields = "__all__"


class MaterialRequestSerializer(TraceSerializerMixin):
    items = MaterialRequestItemSerializer(many=True, read_only=True)
    requester_name = serializers.CharField(source="requester.full_name", read_only=True)
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)

    class Meta:
        model = MaterialRequest
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class DeliveryItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta:
        model = DeliveryItem
        fields = "__all__"


class ExpenseSerializer(TraceSerializerMixin):
    farm_name = serializers.CharField(source="farm.name", read_only=True)
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)
    work_order_code = serializers.CharField(source="work_order.code", read_only=True)
    service_code = serializers.CharField(source="service_log.code", read_only=True)

    class Meta:
        model = Expense
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class DeliverySerializer(TraceSerializerMixin):
    items = DeliveryItemSerializer(many=True, read_only=True)
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)
    pontoon_code = serializers.CharField(source="pontoon.code", read_only=True)
    warehouse_name = serializers.SerializerMethodField()
    request_code = serializers.CharField(source="request.code", read_only=True)

    def get_warehouse_name(self, obj):
        return obj.warehouse.name if obj.warehouse_id else ""
    delivered_by_name = serializers.CharField(source="delivered_by.full_name", read_only=True)
    received_by_name = serializers.CharField(source="received_by.full_name", read_only=True)

    class Meta:
        model = Delivery
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")
