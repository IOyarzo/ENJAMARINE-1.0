from django.contrib import admin

from .models import Delivery, MaterialRequest, Product, StockMovement, Warehouse

admin.site.register(Warehouse)
admin.site.register(Product)
admin.site.register(StockMovement)
admin.site.register(MaterialRequest)
admin.site.register(Delivery)
