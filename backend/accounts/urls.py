from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    AccessLogViewSet,
    AuditLogViewSet,
    NotificationViewSet,
    RefreshView,
    RoleViewSet,
    UserViewSet,
    access_catalog_view,
    activate_view,
    dashboard_view,
    health_view,
    invite_status_view,
    login_view,
    logout_view,
    mail_status_view,
    me_view,
)

router = DefaultRouter()
router.register("roles", RoleViewSet, basename="roles")
router.register("users", UserViewSet, basename="users")
router.register("notifications", NotificationViewSet, basename="notifications")
router.register("access-logs", AccessLogViewSet, basename="access-logs")
router.register("audit-logs", AuditLogViewSet, basename="audit-logs")

urlpatterns = [
    path("health/", health_view),
    path("auth/login/", login_view),
    path("auth/refresh/", RefreshView.as_view()),
    path("auth/logout/", logout_view),
    path("auth/me/", me_view),
    path("auth/invite/", invite_status_view),
    path("auth/activate/", activate_view),
    path("access-catalog/", access_catalog_view),
    path("mail-status/", mail_status_view),
    path("dashboard/", dashboard_view),
    path("", include(router.urls)),
]
