MODULES = (
    "dashboard",
    "hr",
    "contracts",
    "payroll",
    "pontoons",
    "work_orders",
    "logbooks",
    "inventory",
    "deliveries",
    "users",
    "audit",
    "settings",
)

ACTIONS = ("view", "create", "edit", "delete", "approve", "export")

MODULE_CATALOG = (
    {"key": "dashboard", "label": "Dashboard", "modules": ["dashboard"]},
    {"key": "hr", "label": "Gestión de Personal", "modules": ["hr"]},
    {"key": "workers", "label": "Trabajadores", "modules": ["hr"]},
    {"key": "contracts", "label": "Contratos y firmas", "modules": ["contracts"]},
    {"key": "payroll", "label": "Remuneraciones", "modules": ["payroll"]},
    {"key": "pontoons", "label": "Centros de trabajo y pontones", "modules": ["pontoons"]},
    {"key": "work_orders", "label": "Trabajos y órdenes de trabajo", "modules": ["work_orders"]},
    {"key": "logbooks", "label": "Bitácoras", "modules": ["logbooks"]},
    {"key": "inventory", "label": "Inventario", "modules": ["inventory"]},
    {"key": "deliveries", "label": "Entregas", "modules": ["deliveries"]},
    {"key": "audit", "label": "Auditoría", "modules": ["audit"]},
    {"key": "users", "label": "Usuarios y permisos", "modules": ["users"]},
    {"key": "settings", "label": "Configuración y seguridad", "modules": ["settings"]},
)

ACTION_CATALOG = (
    {"key": "view", "label": "Visualizar"},
    {"key": "create", "label": "Crear"},
    {"key": "edit", "label": "Editar"},
    {"key": "delete", "label": "Eliminar"},
    {"key": "approve", "label": "Aprobar"},
    {"key": "export", "label": "Exportar"},
)


def all_permissions():
    return {module: list(ACTIONS) for module in MODULES}


def sanitize_permissions(data):
    clean = {}
    if not isinstance(data, dict):
        return clean
    for module, actions in data.items():
        if module not in MODULES or not isinstance(actions, (list, tuple)):
            continue
        valid = [action for action in ACTIONS if action in actions]
        if valid and "view" not in valid:
            valid.insert(0, "view")
        if valid:
            clean[module] = valid
    return clean

ROLE_PRESETS = {
    "administrador_general": {
        "name": "Administrador general",
        "modules": all_permissions(),
    },
    "recursos_humanos": {
        "name": "Recursos Humanos",
        "modules": {
            "dashboard": ["view"],
            "hr": ["view", "create", "edit", "export"],
            "contracts": ["view"],
            "users": ["view", "create", "edit"],
        },
    },
    "encargado_contratos": {
        "name": "Encargado de contratos",
        "modules": {
            "dashboard": ["view"],
            "hr": ["view"],
            "contracts": ["view", "create", "edit", "export", "approve"],
        },
    },
    "encargado_remuneraciones": {
        "name": "Encargado de remuneraciones",
        "modules": {
            "dashboard": ["view"],
            "hr": ["view"],
            "contracts": ["view"],
            "payroll": ["view", "create", "edit", "export", "approve"],
        },
    },
    "supervisor_operaciones": {
        "name": "Supervisor de operaciones",
        "modules": {
            "dashboard": ["view"],
            "pontoons": ["view", "edit"],
            "work_orders": ["view", "create", "edit", "approve"],
            "logbooks": ["view", "edit", "approve"],
            "deliveries": ["view", "approve"],
            "inventory": ["view"],
        },
    },
    "encargado_inventario": {
        "name": "Encargado de inventario",
        "modules": {
            "dashboard": ["view"],
            "inventory": ["view", "create", "edit", "export"],
            "deliveries": ["view", "create", "edit", "approve"],
            "pontoons": ["view"],
        },
    },
    "operario_acuicola": {
        "name": "Operario acuícola",
        "modules": {
            "dashboard": ["view"],
            "hr": ["view"],
            "contracts": ["view"],
            "work_orders": ["view", "edit"],
            "logbooks": ["view", "create", "edit"],
            "deliveries": ["view", "create"],
            "inventory": ["view"],
        },
    },
}
