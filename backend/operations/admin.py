from django.contrib import admin

from .models import Farm, Logbook, Pontoon, WorkOrder

admin.site.register(Farm)
admin.site.register(Pontoon)
admin.site.register(WorkOrder)
admin.site.register(Logbook)
