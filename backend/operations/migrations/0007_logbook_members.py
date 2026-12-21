from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


def seed_members(apps, schema_editor):
    Logbook = apps.get_model("operations", "Logbook")
    LogbookMember = apps.get_model("operations", "LogbookMember")
    ServiceStaff = apps.get_model("operations", "ServiceStaff")

    for book in Logbook.objects.all():
        employee_ids = []
        if book.worker_id:
            employee_ids.append(book.worker_id)
        if book.author_id and book.author_id not in employee_ids:
            employee_ids.append(book.author_id)
        for person in book.participants.all():
            if person.id not in employee_ids:
                employee_ids.append(person.id)
        for employee_id in employee_ids:
            if not LogbookMember.objects.filter(logbook=book, employee_id=employee_id).exists():
                LogbookMember.objects.create(
                    logbook=book,
                    employee_id=employee_id,
                    status=book.status,
                    check_in=book.assigned_at,
                    check_out=book.completed_at,
                    completed_at=book.completed_at,
                    observations="",
                )

    for staff in ServiceStaff.objects.all():
        changed = False
        if staff.check_out and staff.status == "pending":
            staff.status = "done"
            staff.completed_at = staff.check_out
            changed = True
        elif staff.check_in and staff.status == "pending":
            staff.status = "in_progress"
            changed = True
        if changed:
            staff.save()


class Migration(migrations.Migration):

    dependencies = [
        ("operations", "0006_logbook_worker_assignment"),
        ("workforce", "0006_alter_employee_last_name"),
    ]

    operations = [
        migrations.AddField(
            model_name="logbook",
            name="supervisor",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="supervised_logbooks",
                to="workforce.employee",
            ),
        ),
        migrations.AddField(
            model_name="servicestaff",
            name="status",
            field=models.CharField(
                choices=[
                    ("pending", "Por realizar"),
                    ("in_progress", "En ejecución"),
                    ("done", "Finalizado"),
                    ("review", "En revisión"),
                    ("observed", "Observado"),
                ],
                default="pending",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="servicestaff",
            name="notes",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="servicestaff",
            name="completed_at",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name="LogbookMember",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("code", models.CharField(blank=True, max_length=24, null=True, unique=True)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("pending", "Por realizar"),
                            ("in_progress", "En ejecución"),
                            ("done", "Finalizado"),
                            ("review", "En revisión"),
                            ("observed", "Observado"),
                        ],
                        default="pending",
                        max_length=20,
                    ),
                ),
                ("observations", models.TextField(blank=True)),
                ("check_in", models.DateField(blank=True, null=True)),
                ("check_out", models.DateField(blank=True, null=True)),
                ("completed_at", models.DateField(blank=True, null=True)),
                ("lodging", models.CharField(blank=True, max_length=220)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("is_deleted", models.BooleanField(default=False)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to="accounts.user",
                    ),
                ),
                (
                    "deleted_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to="accounts.user",
                    ),
                ),
                (
                    "employee",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="logbook_memberships",
                        to="workforce.employee",
                    ),
                ),
                (
                    "logbook",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="members",
                        to="operations.logbook",
                    ),
                ),
                (
                    "updated_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to="accounts.user",
                    ),
                ),
            ],
            options={
                "ordering": ["id"],
            },
        ),
        migrations.AddConstraint(
            model_name="logbookmember",
            constraint=models.UniqueConstraint(fields=("logbook", "employee"), name="uniq_logbook_member_employee"),
        ),
        migrations.RunPython(seed_members, migrations.RunPython.noop),
    ]
