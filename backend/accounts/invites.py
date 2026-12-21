import secrets
from datetime import timedelta

from django.utils import timezone

from .mail import send_invite_email
from .models import AccountInvite


def generate_temporary_password():
    return secrets.token_urlsafe(18)


def issue_invite(user):
    AccountInvite.objects.filter(user=user, used_at__isnull=True).update(used_at=timezone.now())
    token = secrets.token_urlsafe(32)
    AccountInvite.objects.create(
        user=user,
        token=token,
        expires_at=timezone.now() + timedelta(days=7),
    )
    sent, url, destination, reason = send_invite_email(user, token)
    user.must_set_password = True
    user.set_password(generate_temporary_password())
    user.save(update_fields=["must_set_password", "password"])
    return sent, url, destination, reason
