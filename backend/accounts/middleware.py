from django.utils import timezone


class AuditRequestMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        user = getattr(request, "user", None)
        if user and user.is_authenticated:
            type(user).objects.filter(pk=user.pk).update(last_seen_at=timezone.now())
        return response
