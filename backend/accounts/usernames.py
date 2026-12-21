import re
import unicodedata

from .models import User

INSTITUTIONAL_DOMAIN = "enjamarine.cl"


def slug_token(value):
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(char for char in text if not unicodedata.combining(char))
    text = text.lower()
    return re.sub(r"[^a-z0-9]+", "", text)


def name_tokens(value):
    return [token for token in (slug_token(part) for part in str(value or "").split()) if token]


def institutional_bases(first_name, last_name):
    firsts = name_tokens(first_name)
    lasts = name_tokens(last_name)
    if not firsts:
        raise ValueError("El trabajador necesita un nombre para generar el usuario institucional.")
    first = firsts[0]
    if not lasts:
        return [first]
    bases = [f"{first}.{lasts[0]}"]
    if len(lasts) > 1:
        bases.append(f"{first}.{lasts[0]}.{lasts[1]}")
        bases.append(f"{first}.{lasts[1]}")
    return bases


def taken_usernames(exclude_id=None):
    queryset = User.objects.all()
    if exclude_id:
        queryset = queryset.exclude(pk=exclude_id)
    return {str(email or "").strip().lower() for email in queryset.values_list("email", flat=True)}


def next_institutional_username(first_name, last_name, exclude_id=None):
    bases = institutional_bases(first_name, last_name)
    taken = taken_usernames(exclude_id)
    for base in bases:
        candidate = f"{base}@{INSTITUTIONAL_DOMAIN}"
        if candidate not in taken:
            return candidate
    base = bases[0]
    suffix = 2
    while True:
        candidate = f"{base}{suffix}@{INSTITUTIONAL_DOMAIN}"
        if candidate not in taken:
            return candidate
        suffix += 1


def is_institutional_username(value):
    return str(value or "").strip().lower().endswith(f"@{INSTITUTIONAL_DOMAIN}")
