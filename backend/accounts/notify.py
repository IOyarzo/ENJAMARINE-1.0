from .models import Notification, User


def notify_employee(employee_id, kind, title, body=""):
    if not employee_id:
        return
    user = User.objects.filter(employee_id=employee_id, is_active=True).first()
    if not user:
        return
    Notification.objects.create(user=user, kind=kind, title=title[:160], body=(body or "")[:255])


def notify_employees(employee_ids, kind, title, body=""):
    for employee_id in {value for value in employee_ids if value}:
        notify_employee(employee_id, kind, title, body)
