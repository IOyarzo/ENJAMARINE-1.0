import os

from django.core.management.base import BaseCommand

from accounts.models import Role, User
from accounts.modules import ROLE_PRESETS


class Command(BaseCommand):
    help = "Crea perfiles base y, si hay variables de entorno, el administrador inicial."

    def handle(self, *args, **options):
        for code, preset in ROLE_PRESETS.items():
            Role.objects.update_or_create(
                code=code,
                defaults={
                    "name": preset["name"],
                    "is_admin": code == "administrador_general",
                    "permissions": preset["modules"],
                },
            )
        self.stdout.write(self.style.SUCCESS("Perfiles base actualizados."))

        email = os.environ.get("ENJAMARINE_ADMIN_EMAIL", "").strip().lower()
        password = os.environ.get("ENJAMARINE_ADMIN_PASSWORD", "")
        if not email or not password:
            self.stdout.write("Sin ENJAMARINE_ADMIN_EMAIL/PASSWORD: no se creó administrador.")
            return

        role = Role.objects.get(code="administrador_general")
        user, created = User.objects.get_or_create(
            email=email,
            defaults={"username": email, "role": role, "is_staff": True, "is_superuser": True, "is_active": True},
        )
        user.role = role
        user.account_type = User.AccountType.ADMIN
        user.permissions = None
        user.is_staff = True
        user.is_superuser = True
        user.is_active = True
        user.must_set_password = False
        user.set_password(password)
        user.save()
        self.stdout.write(self.style.SUCCESS(f"Administrador {'creado' if created else 'actualizado'}: {email}"))
