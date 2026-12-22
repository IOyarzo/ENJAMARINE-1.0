from django.db import migrations, models


def copy_employee_ruts(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    for user in User.objects.select_related("employee").all():
        employee = user.employee
        rut = getattr(employee, "rut", None) if employee else None
        if rut and not user.rut:
            user.rut = rut
            user.save(update_fields=["rut"])


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0005_user_personal_email"),
        ("workforce", "0007_personnel_contracts_signatures"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="rut",
            field=models.CharField(blank=True, max_length=16, null=True, unique=True),
        ),
        migrations.RunPython(copy_employee_ruts, migrations.RunPython.noop),
    ]
