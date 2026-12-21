from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    FarmViewSet,
    LogbookAttachmentViewSet,
    LogbookViewSet,
    PontoonDocumentViewSet,
    PontoonViewSet,
    ServiceAttachmentViewSet,
    ServiceLogViewSet,
    ServiceOtherViewSet,
    ServiceStaffViewSet,
    ServiceTransportViewSet,
    WorkAttachmentViewSet,
    WorkOrderViewSet,
    WorkProgressViewSet,
)

router = DefaultRouter()
router.register("farms", FarmViewSet, basename="farms")
router.register("pontoons", PontoonViewSet, basename="pontoons")
router.register("pontoon-documents", PontoonDocumentViewSet, basename="pontoon-documents")
router.register("work-orders", WorkOrderViewSet, basename="work-orders")
router.register("work-progress", WorkProgressViewSet, basename="work-progress")
router.register("work-attachments", WorkAttachmentViewSet, basename="work-attachments")
router.register("logbooks", LogbookViewSet, basename="logbooks")
router.register("logbook-attachments", LogbookAttachmentViewSet, basename="logbook-attachments")
router.register("service-logs", ServiceLogViewSet, basename="service-logs")
router.register("service-staff", ServiceStaffViewSet, basename="service-staff")
router.register("service-transports", ServiceTransportViewSet, basename="service-transports")
router.register("service-others", ServiceOtherViewSet, basename="service-others")
router.register("service-attachments", ServiceAttachmentViewSet, basename="service-attachments")

urlpatterns = [path("", include(router.urls))]
