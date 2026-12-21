from django.db import migrations, models
import django.db.models.deletion


def copy_author_to_worker(apps, schema_editor):
    Logbook = apps.get_model("operations", "Logbook")
    for book in Logbook.objects.all():
        changed = False
        if book.author_id and not book.worker_id:
            book.worker_id = book.author_id
            changed = True
        if not book.title and book.work_done:
            book.title = book.work_done[:180]
            changed = True
        if not book.assigned_at and book.recorded_at:
            book.assigned_at = book.recorded_at.date()
            changed = True
        if not book.scheduled_at and book.recorded_at:
            book.scheduled_at = book.recorded_at.date()
            changed = True
        if changed:
            book.save()


class Migration(migrations.Migration):

    dependencies = [
        ("operations", "0005_serviceattachment"),
        ("workforce", "0006_alter_employee_last_name"),
    ]

    operations = [
        migrations.AddField(
            model_name="logbook",
            name="worker",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="assigned_logbooks",
                to="workforce.employee",
            ),
        ),
        migrations.AddField(
            model_name="logbook",
            name="title",
            field=models.CharField(blank=True, max_length=180),
        ),
        migrations.AddField(
            model_name="logbook",
            name="assigned_at",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="logbook",
            name="scheduled_at",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="logbook",
            name="completed_at",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="logbook",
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
        migrations.RunPython(copy_author_to_worker, migrations.RunPython.noop),
    ]
