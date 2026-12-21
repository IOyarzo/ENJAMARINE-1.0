from django.apps import apps
from django.core.management.base import BaseCommand

from accounts.coding import assign_code, sync_sequence


CODED_MODELS = [
    ("accounts", "User"),
    ("workforce", "Employee"),
    ("workforce", "EmployeeDocument"),
    ("workforce", "EmploymentHistory"),
    ("workforce", "Contract"),
    ("workforce", "ContractAnnex"),
    ("workforce", "PayrollPeriod"),
    ("workforce", "Payslip"),
    ("operations", "Farm"),
    ("operations", "Pontoon"),
    ("operations", "PontoonDocument"),
    ("operations", "WorkOrder"),
    ("operations", "WorkProgress"),
    ("operations", "WorkAttachment"),
    ("operations", "Logbook"),
    ("operations", "LogbookAttachment"),
    ("warehouse", "Warehouse"),
    ("warehouse", "Product"),
    ("warehouse", "StockMovement"),
    ("warehouse", "MaterialRequest"),
    ("warehouse", "Delivery"),
]


class Command(BaseCommand):
    help = "Asigna identificadores correlativos a registros existentes que aún no tienen código."

    def handle(self, *args, **options):
        for app_label, model_name in CODED_MODELS:
            model = apps.get_model(app_label, model_name)
            manager = getattr(model, "all_objects", model._base_manager)
            prefix = getattr(model, "CODE_PREFIX", "REG")
            key = getattr(model, "CODE_KEY", model._meta.label_lower)
            last_value = 0
            assigned = 0
            for obj in manager.all().order_by("id"):
                current = getattr(obj, "code", None) or ""
                if hasattr(obj, "operational_code") and current and not current.startswith(f"{prefix}-"):
                    if not obj.operational_code:
                        obj.operational_code = current
                        manager.filter(pk=obj.pk).update(operational_code=current)
                    current = ""
                    manager.filter(pk=obj.pk).update(code=None)
                    obj.code = None
                if current.startswith(f"{prefix}-"):
                    try:
                        last_value = max(last_value, int(current.split("-")[-1]))
                    except ValueError:
                        pass
                    continue
                if current.startswith("CTR-"):
                    try:
                        last_value = max(last_value, int(current.split("-")[-1]))
                    except ValueError:
                        pass
                    manager.filter(pk=obj.pk).update(code=None)
                    obj.code = None
                assign_code(obj)
                assigned += 1
                try:
                    last_value = max(last_value, int(str(obj.code).split("-")[-1]))
                except ValueError:
                    pass
            sync_sequence(key, prefix, last_value)
            self.stdout.write(f"{model._meta.label}: {assigned} códigos asignados, secuencia {prefix}-{last_value:06d}")
