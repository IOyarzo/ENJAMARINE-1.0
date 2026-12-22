export type ModuleKey =
  | "dashboard"
  | "hr"
  | "contracts"
  | "payroll"
  | "pontoons"
  | "work_orders"
  | "logbooks"
  | "inventory"
  | "deliveries"
  | "users"
  | "audit"
  | "settings";

export type ActionKey = "view" | "create" | "edit" | "delete" | "approve" | "export";

export type Permissions = Partial<Record<ModuleKey, ActionKey[]>>;

export type AccountType = "admin" | "standard";

export type User = {
  id: number;
  code?: string;
  email: string;
  rut?: string | null;
  personal_email?: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  account_type?: AccountType;
  account_type_label?: string;
  account_status?: string;
  role: number | null;
  role_name: string;
  employee: number | null;
  employee_name: string;
  must_set_password?: boolean;
  permissions: Permissions;
  custom_permissions?: Permissions | null;
};

export type Page<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};
