from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from accounts.views import health_view

urlpatterns = [
    path("", health_view),
    path("health/", health_view),
    path("admin/", admin.site.urls),
    path("api/", include("accounts.urls")),
    path("api/", include("workforce.urls")),
    path("api/", include("operations.urls")),
    path("api/", include("warehouse.urls")),
]

urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
