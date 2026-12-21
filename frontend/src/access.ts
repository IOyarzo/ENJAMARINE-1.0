import type { ActionKey, ModuleKey, Permissions } from "./types";

export const ACTION_OPTIONS: { key: ActionKey; label: string }[] = [
  { key: "view", label: "Visualizar" },
  { key: "create", label: "Crear" },
  { key: "edit", label: "Editar" },
  { key: "delete", label: "Eliminar" },
  { key: "approve", label: "Aprobar" },
  { key: "export", label: "Exportar" },
];

export const ACCESS_MODULES: { key: string; label: string; module: ModuleKey }[] = [
  { key: "dashboard", label: "Dashboard", module: "dashboard" },
  { key: "hr", label: "Gestión de Personal", module: "hr" },
  { key: "workers", label: "Trabajadores", module: "hr" },
  { key: "contracts", label: "Contratos y firmas", module: "contracts" },
  { key: "payroll", label: "Remuneraciones", module: "payroll" },
  { key: "pontoons", label: "Centros de trabajo y pontones", module: "pontoons" },
  { key: "work_orders", label: "Trabajos y órdenes de trabajo", module: "work_orders" },
  { key: "logbooks", label: "Bitácoras", module: "logbooks" },
  { key: "inventory", label: "Inventario", module: "inventory" },
  { key: "deliveries", label: "Entregas", module: "deliveries" },
  { key: "audit", label: "Auditoría", module: "audit" },
  { key: "users", label: "Usuarios y permisos", module: "users" },
  { key: "settings", label: "Configuración y seguridad", module: "settings" },
];

export const MODULE_PATHS: { module: ModuleKey; path: string }[] = [
  { module: "dashboard", path: "/" },
  { module: "hr", path: "/personal" },
  { module: "users", path: "/seguridad" },
  { module: "contracts", path: "/personal" },
  { module: "payroll", path: "/remuneraciones" },
  { module: "pontoons", path: "/pontones" },
  { module: "work_orders", path: "/bitacoras?vista=ordenes" },
  { module: "logbooks", path: "/bitacoras" },
  { module: "inventory", path: "/inventario" },
  { module: "deliveries", path: "/inventario?seccion=entregas" },
  { module: "audit", path: "/seguridad?seccion=auditoria" },
  { module: "settings", path: "/configuracion" },
];

export function emptyPermissions(): Permissions {
  return {};
}

export function fullPermissions(): Permissions {
  const data: Permissions = {};
  for (const item of ACCESS_MODULES) {
    data[item.module] = ACTION_OPTIONS.map((action) => action.key);
  }
  return data;
}

export function firstAllowedPath(can: (module: ModuleKey) => boolean) {
  return MODULE_PATHS.find((item) => can(item.module))?.path || "";
}
