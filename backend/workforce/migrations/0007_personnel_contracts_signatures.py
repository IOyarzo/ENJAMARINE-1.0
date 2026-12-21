from django.db import migrations, models
import django.db.models.deletion
import django.db.models.manager
import django.utils.timezone


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0004_user_account_type_permissions_invite"),
        ("workforce", "0006_alter_employee_last_name"),
    ]

    operations = [
        migrations.AddField(
            model_name="contract",
            name="previous_contract",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="renewals", to="workforce.contract"),
        ),
        migrations.AddField(
            model_name="contract",
            name="version",
            field=models.PositiveSmallIntegerField(default=1),
        ),
        migrations.AddField(
            model_name="contract",
            name="signed_document",
            field=models.FileField(blank=True, upload_to="contracts/signed/"),
        ),
        migrations.AddField(
            model_name="contract",
            name="signature_provider",
            field=models.CharField(blank=True, max_length=40),
        ),
        migrations.AlterField(
            model_name="contract",
            name="status",
            field=models.CharField(
                choices=[
                    ("draft", "Borrador"),
                    ("pending_signature", "Pendiente de firma"),
                    ("signed", "Firmado"),
                    ("active", "Vigente"),
                    ("expiring", "Próximo a vencer"),
                    ("expired", "Vencido"),
                    ("ended", "Finalizado"),
                ],
                default="draft",
                max_length=24,
            ),
        ),
        migrations.CreateModel(
            name="ContractSignature",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("code", models.CharField(blank=True, max_length=24, null=True, unique=True)),
                ("party", models.CharField(choices=[("worker", "Trabajador"), ("company", "Empresa")], max_length=20)),
                ("signer_name", models.CharField(blank=True, max_length=160)),
                ("signer_email", models.EmailField(blank=True, max_length=254)),
                ("signer_rut", models.CharField(blank=True, max_length=16)),
                ("method", models.CharField(choices=[("internal_canvas", "Constancia interna"), ("electronic_provider", "Firma electrónica del prestador")], default="electronic_provider", max_length=32)),
                ("provider", models.CharField(blank=True, max_length=40)),
                ("status", models.CharField(choices=[("pending", "Pendiente"), ("sent", "Enviada"), ("signed", "Firmada"), ("rejected", "Rechazada"), ("failed", "No enviada")], default="pending", max_length=20)),
                ("provider_reference", models.CharField(blank=True, max_length=120)),
                ("notes", models.TextField(blank=True)),
                ("requested_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("signed_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("is_deleted", models.BooleanField(default=False)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("annex", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name="signatures", to="workforce.contractannex")),
                ("contract", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="signatures", to="workforce.contract")),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to="accounts.user")),
                ("deleted_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to="accounts.user")),
                ("updated_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+", to="accounts.user")),
            ],
            options={
                "ordering": ["-requested_at"],
                "base_manager_name": "all_objects",
            },
            managers=[
                ("objects", django.db.models.manager.Manager()),
                ("all_objects", django.db.models.manager.Manager()),
            ],
        ),
    ]
