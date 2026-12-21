from django.db import migrations, models
import django.db.models.deletion


def mark_existing_admins(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    for user in User.objects.select_related("role").all():
        if user.is_superuser or (user.role_id and user.role.is_admin):
            user.account_type = "admin"
            user.permissions = None
            user.save(update_fields=["account_type", "permissions"])


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0003_recordsequence_user_code"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="account_type",
            field=models.CharField(
                choices=[("admin", "Usuario administrador"), ("standard", "Usuario estándar")],
                default="standard",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="user",
            name="permissions",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name="AccountInvite",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("token", models.CharField(max_length=80, unique=True)),
                ("expires_at", models.DateTimeField()),
                ("used_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="invites", to="accounts.user")),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.RunPython(mark_existing_admins, migrations.RunPython.noop),
    ]
