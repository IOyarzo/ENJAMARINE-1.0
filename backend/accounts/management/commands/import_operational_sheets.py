from datetime import date
from pathlib import Path

from django.core.management.base import BaseCommand
from openpyxl import load_workbook

from operations.models import Farm, Pontoon, ServiceLog, ServiceOther, ServiceStaff, ServiceTransport, WorkOrder
from workforce.models import Employee

DOWNLOADS = Path.home() / "Downloads"


def split_name(full_name):
    parts = [part for part in full_name.replace(".", " ").split() if part]
    if len(parts) >= 4:
        return " ".join(parts[:-2]), " ".join(parts[-2:])
    if len(parts) == 3:
        return parts[0], " ".join(parts[1:])
    if len(parts) == 2:
        return parts[0], parts[1]
    return full_name.strip(), ""


def clean(value):
    if value is None:
        return ""
    return str(value).replace("\xa0", " ").strip()


class Command(BaseCommand):
    help = "Incorpora la planilla de operarios y la bitácora de servicios en los módulos existentes."

    def handle(self, *args, **options):
        workers = self.import_workers(DOWNLOADS / "GANTT OPERARIOS 2027.xlsx")
        self.import_service_log(DOWNLOADS / "BITACORA DE SERVICIOS 2027.xlsx")
        self.stdout.write(self.style.SUCCESS(f"Operarios incorporados o actualizados: {workers}"))

    def import_workers(self, path):
        if not path.exists():
            self.stdout.write(f"No se encontró {path.name}")
            return 0
        sheet = load_workbook(path, data_only=True).active
        count = 0
        for row in sheet.iter_rows(min_row=2, values_only=True):
            rut = clean(row[0]) or None
            full_name = clean(row[1])
            if not full_name:
                continue
            first_name, last_name = split_name(full_name)
            defaults = {
                "first_name": first_name,
                "last_name": last_name,
                "position": clean(row[2]),
                "city": clean(row[3]),
                "category": clean(row[4]),
                "position_detail": clean(row[5]),
                "sea_experience": clean(row[6]),
                "freshwater_experience": clean(row[7]),
                "phone": clean(row[8]),
                "status": Employee.Status.ACTIVE,
            }
            employee = None
            if rut:
                employee = Employee.all_objects.filter(rut=rut).first()
            if employee is None:
                employee = Employee.all_objects.filter(first_name=first_name, last_name=last_name, rut__isnull=True).first()
            if employee:
                for key, value in defaults.items():
                    setattr(employee, key, value)
                if rut:
                    employee.rut = rut
                employee.is_deleted = False
                employee.save()
            else:
                Employee.objects.create(rut=rut, **defaults)
            count += 1
        return count

    def import_service_log(self, path):
        if not path.exists():
            self.stdout.write(f"No se encontró {path.name}")
            return
        if ServiceLog.objects.filter(center_client_job__icontains="CENTRO HUELMO").exists():
            self.stdout.write("La bitácora de servicios de Huelmo ya estaba incorporada.")
            return

        farm, _ = Farm.objects.get_or_create(name="HUELMO", defaults={"location": "HUELMO"})
        pontoon, _ = Pontoon.objects.get_or_create(farm=farm, name="PONTON BASE CENTRO")
        order, _ = WorkOrder.objects.get_or_create(
            title="APOYO MORTALIDAD",
            pontoon=pontoon,
            defaults={"description": "CENTRO HUELMO MOWI APOYO MORTALIDAD", "status": WorkOrder.Status.DONE},
        )
        service = ServiceLog.objects.create(
            date_label="10-11 AL 20-11",
            center_client_job="CENTRO HUELMO MOWI APOYO MORTALIDAD",
            farm=farm,
            pontoon=pontoon,
            work_order=order,
            meal_allowance="SE LES DA ALMUERZO PARA AMBOS",
            meal_price=14000,
            others_price=300000,
            staff_summary="2 OPERARIOS",
        )
        ServiceStaff.objects.create(
            service=service,
            personal_name="PEDRITO",
            check_in=date(2026, 11, 10),
            check_out=date(2026, 11, 20),
            lodging="SE QUEDA 1 EN PENSION",
            lodging_price=40000,
            people_count=1,
            days=11,
            days_total=440000,
        )
        ServiceStaff.objects.create(
            service=service,
            personal_name="JUAN",
            check_in=date(2026, 11, 10),
            check_out=date(2026, 11, 20),
            lodging="SE QUEDA EN PONTON BASE CENTRO",
            lodging_price=0,
            people_count=0,
            days=0,
            days_total=0,
        )
        ServiceTransport.objects.create(
            service=service,
            mobilization="TAXI PEDRO DESDE PUERTO MONTT TERMINAL A CENTRO",
            price=26000,
            outbound=1,
            total=26000,
        )
        ServiceTransport.objects.create(
            service=service,
            mobilization="LO TRASLADAMOS NOSOTROS (EMPRESA)",
            price=26000,
            inbound=1,
            total=26000,
        )
        for detail, price in (
            ("SE LES COMPRA EPP COMPLETO A AMBOS", None),
            ("BOTAS", None),
            ("CHALECO", None),
            ("TERMICO COMPLETO", None),
            ("OVEROL", None),
            ("TRAJE DE AGUA", None),
            ("GUANTES", None),
            ("OTROS", 300000),
            ("TERMINO FAENA SE DEVUELVE EPP", None),
        ):
            ServiceOther.objects.create(service=service, detail=detail, price=price)
        self.stdout.write(self.style.SUCCESS(f"Bitácora de servicios incorporada: {service.code}"))
