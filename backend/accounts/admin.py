from django.contrib import admin

from .models import AccessLog, AuditLog, Notification, PermissionGrant, RecordSequence, Role, User

admin.site.register(RecordSequence)

admin.site.register(Role)
admin.site.register(User)
admin.site.register(PermissionGrant)
admin.site.register(AccessLog)
admin.site.register(AuditLog)
admin.site.register(Notification)
