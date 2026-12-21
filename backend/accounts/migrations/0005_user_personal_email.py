from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0004_user_account_type_permissions_invite"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="personal_email",
            field=models.EmailField(blank=True, max_length=254),
        ),
    ]
