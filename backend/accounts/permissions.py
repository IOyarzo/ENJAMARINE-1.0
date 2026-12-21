from rest_framework.permissions import BasePermission


class HasModulePermission(BasePermission):
    module = ""
    action_map = {
        "GET": "view",
        "HEAD": "view",
        "OPTIONS": "view",
        "POST": "create",
        "PUT": "edit",
        "PATCH": "edit",
        "DELETE": "delete",
    }

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        module = getattr(view, "module", self.module)
        action = getattr(view, "required_action", None) or self.action_map.get(request.method, "view")
        if request.method == "POST" and getattr(view, "action", "") in {"approve", "close", "receive"}:
            action = "approve" if user.has_module_perm(module, "approve") else "edit"
        if request.method == "POST" and getattr(view, "action", "") in {"guided"}:
            action = "create"
        if request.method == "POST" and getattr(view, "action", "") in {"complete", "member", "participation"}:
            action = "view"
        if request.method == "POST" and getattr(view, "action", "") in {"upload_document", "account", "invite", "reset_credentials", "unlock"}:
            action = "edit"
        if request.method == "POST" and getattr(view, "action", "") in {"send_for_signature"}:
            action = "approve" if user.has_module_perm(module, "approve") else "edit"
        return user.has_module_perm(module, action)
