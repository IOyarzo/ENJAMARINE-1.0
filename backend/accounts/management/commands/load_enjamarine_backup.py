from pathlib import Path

from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Carga un respaldo dumpdata sin crear datos de prueba."

    def add_arguments(self, parser):
        parser.add_argument("dump_path")

    def handle(self, *args, **options):
        dump_path = Path(options["dump_path"])
        if not dump_path.exists():
            raise CommandError(f"No existe el respaldo: {dump_path}")
        call_command("loaddata", str(dump_path))
        self.stdout.write(self.style.SUCCESS(f"Respaldo cargado desde {dump_path}"))
