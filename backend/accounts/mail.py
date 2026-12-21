import os
import smtplib
import ssl
from email.message import EmailMessage
from pathlib import Path

from .usernames import is_institutional_username

ROOT_DIR = Path(__file__).resolve().parent.parent.parent


def load_env():
    env_path = ROOT_DIR / ".env"
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def portal_base():
    load_env()
    return os.environ.get("ENJAMARINE_PORTAL", "http://127.0.0.1:5500/portal").rstrip("/")


def env_file_values():
    values = {}
    env_path = ROOT_DIR / ".env"
    if not env_path.exists():
        return values
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def smtp_credentials():
    load_env()
    file_values = env_file_values()
    smtp_user = (file_values.get("SMTP_USER") or os.environ.get("SMTP_USER", "")).strip()
    smtp_pass = (file_values.get("SMTP_PASS") or os.environ.get("SMTP_PASS", "")).replace(" ", "")
    return smtp_user, smtp_pass


def smtp_configured():
    smtp_user, smtp_pass = smtp_credentials()
    return bool(smtp_user and smtp_pass)


def invite_destination(user):
    personal = str(getattr(user, "personal_email", "") or "").strip().lower()
    if personal:
        return personal
    employee = getattr(user, "employee", None)
    employee_email = str(getattr(employee, "email", "") or "").strip().lower()
    if employee_email:
        return employee_email
    login_email = str(getattr(user, "email", "") or "").strip().lower()
    if login_email and not is_institutional_username(login_email):
        return login_email
    return ""


def send_invite_email(user, token):
    smtp_user, smtp_pass = smtp_credentials()
    activate_url = f"{portal_base()}/activar?token={token}"
    destination = invite_destination(user)
    if not destination:
        return False, activate_url, destination, "missing_destination"
    if not smtp_user or not smtp_pass:
        return False, activate_url, destination, "smtp_not_configured"

    username = user.email
    message = EmailMessage()
    message["Subject"] = "Invitación al portal ENJAMARINE"
    message["From"] = smtp_user
    message["To"] = destination
    message.set_content(
        "Hola,\n\n"
        "Se creó una cuenta para ti en el portal interno de ENJAMARINE.\n"
        f"Tu usuario institucional para ingresar es: {username}\n"
        "Este usuario sirve solo para acceder al portal. No es una casilla de correo.\n\n"
        f"Activa tu acceso y define tu contraseña personal en este enlace:\n{activate_url}\n\n"
        "El enlace vence en 7 días. Hasta que definas tu contraseña no podrás usar el portal con normalidad.\n"
    )
    try:
        context = ssl.create_default_context()
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=20) as smtp:
            smtp.starttls(context=context)
            smtp.login(smtp_user, smtp_pass)
            smtp.send_message(message)
        return True, activate_url, destination, "sent"
    except Exception:
        return False, activate_url, destination, "smtp_error"
