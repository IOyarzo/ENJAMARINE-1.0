from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    DeliveryItemViewSet,
    DeliveryViewSet,
    ExpenseViewSet,
    MaterialRequestItemViewSet,
    MaterialRequestViewSet,
    ProductViewSet,
    StockMovementViewSet,
    WarehouseViewSet,
)

router = DefaultRouter()
router.register("warehouses", WarehouseViewSet, basename="warehouses")
router.register("products", ProductViewSet, basename="products")
router.register("stock-movements", StockMovementViewSet, basename="stock-movements")
router.register("material-requests", MaterialRequestViewSet, basename="material-requests")
router.register("material-request-items", MaterialRequestItemViewSet, basename="material-request-items")
router.register("deliveries", DeliveryViewSet, basename="deliveries")
router.register("delivery-items", DeliveryItemViewSet, basename="delivery-items")
router.register("expenses", ExpenseViewSet, basename="expenses")

urlpatterns = [path("", include(router.urls))]
