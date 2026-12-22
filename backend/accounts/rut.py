import re

from workforce.models import Employee

from .models import User


TEST_RUT = "19"


def compact_rut(value):
    return re.sub(r"[^0-9K]", "", str(value or "").upper())


def is_test_rut(value):
    return compact_rut(value) == TEST_RUT


def format_rut(value):
    compact = compact_rut(value)
    if len(compact) < 2:
        return ""
    body, verifier = compact[:-1], compact[-1]
    groups = []
    while body:
        groups.append(body[-3:])
        body = body[:-3]
    return f"{'.'.join(reversed(groups))}-{verifier}"


def rut_is_valid(value):
    compact = compact_rut(value)
    if is_test_rut(compact):
        return True
    if not re.fullmatch(r"\d{7,8}[0-9K]", compact):
        return False
    body, verifier = compact[:-1], compact[-1]
    total = 0
    factor = 2
    for digit in reversed(body):
        total += int(digit) * factor
        factor = 2 if factor == 7 else factor + 1
    remainder = 11 - (total % 11)
    expected = "0" if remainder == 11 else "K" if remainder == 10 else str(remainder)
    return verifier == expected


def account_email_for_rut(value):
    return f"{compact_rut(value).lower()}@rut.enjamarine.local"


def find_user_for_login(identifier):
    raw = str(identifier or "").strip()
    if not raw:
        return None
    if "@" in raw:
        return User.objects.filter(email=raw.lower()).first()
    compact = compact_rut(raw)
    if compact:
        for user in User.objects.exclude(rut__isnull=True).exclude(rut=""):
            if compact_rut(user.rut) == compact:
                return user
        employee = next((item for item in Employee.objects.exclude(rut__isnull=True).exclude(rut="") if compact_rut(item.rut) == compact), None)
        if employee:
            account = getattr(employee, "account", None)
            if account:
                return account
    return User.objects.filter(email=raw.lower()).first()
