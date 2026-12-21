from django.conf import settings
from django.db import models
from django.utils import timezone

from .coding import assign_code


class AliveManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(is_deleted=False)


class CodedMixin:
    CODE_KEY = ""
    CODE_PREFIX = "REG"

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.code:
            assign_code(self)

    def soft_delete(self, user=None):
        self.is_deleted = True
        self.deleted_at = timezone.now()
        self.deleted_by = user
        update_fields = ["is_deleted", "deleted_at", "deleted_by"]
        if hasattr(self, "updated_at"):
            update_fields.append("updated_at")
        if hasattr(self, "updated_by"):
            self.updated_by = user
            update_fields.append("updated_by")
        self.save(update_fields=update_fields)


def trace_created_by():
    return models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )


def trace_updated_by():
    return models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )


def trace_deleted_by():
    return models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )


def code_field():
    return models.CharField(max_length=24, unique=True, null=True, blank=True)
