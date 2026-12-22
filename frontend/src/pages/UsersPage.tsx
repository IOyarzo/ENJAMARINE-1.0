import { Copy, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, apiList } from "../api";
import { ACCESS_MODULES, ACTION_OPTIONS, fullPermissions } from "../access";
import { useAuth } from "../auth";
import { Badge } from "../components/ui/badge";
import { sanitizeRutInput } from "../rut";
import type { AccountType, ActionKey, Permissions, User } from "../types";

type Role = { id: number; code: string; name: string; is_admin: boolean; permissions: Permissions };
type Employee = { id: number; code: string; full_name: string; first_name: string; last_name: string; email: string; rut: string | null };
type FormState = {
  rut: string;
  password: string;
  confirm: string;
  personal_email: string;
  first_name: string;
  last_name: string;
  account_type: AccountType;
  role: string;
  employee: string;
  is_active: boolean;
  full_access: boolean;
  permissions: Permissions;
};

const EMPTY_FORM: FormState = {
  rut: "",
  password: "",
  confirm: "",
  personal_email: "",
  first_name: "",
  last_name: "",
  account_type: "standard",
  role: "",
  employee: "",
  is_active: true,
  full_access: false,
  permissions: { dashboard: ["view"] },
};

function clonePermissions(source?: Permissions | null): Permissions {
  const next: Permissions = {};
  for (const [module, actions] of Object.entries(source || {})) {
    next[module as keyof Permissions] = [...(actions || [])];
  }
  return next;
}

function accountStatus(row: User) {
  return row.account_status || (!row.is_active ? "Inactivo" : row.must_set_password ? "Pendiente de contraseña" : "Activo");
}

function loginLabel(row: User) {
  return row.rut || "Sin RUT";
}

export function UsersPage({ embedded = false }: { embedded?: boolean }) {
  const { can } = useAuth();
  const [rows, setRows] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [current, setCurrent] = useState<User | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<User | null>(null);
  const [pendingReset, setPendingReset] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [copied, setCopied] = useState("");

  async function load() {
    try {
      const [users, roleRows] = await Promise.all([
        apiList<User>("/api/users/"),
        apiList<Role>("/api/roles/"),
      ]);
      setRows(users);
      setRoles(roleRows);
      try {
        setEmployees(await apiList<Employee>("/api/employees/"));
      } catch {
        setEmployees([]);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar usuarios.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (success) toast.success(success);
  }, [success]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (!text) return true;
      return [row.code, row.rut, row.email, row.personal_email, row.first_name, row.last_name, row.account_type_label, row.role_name, row.employee_name, accountStatus(row)]
        .join(" ")
        .toLowerCase()
        .includes(text);
    });
  }, [rows, query]);

  function openCreate() {
    setCurrent(null);
    setForm({ ...EMPTY_FORM, permissions: { dashboard: ["view"] } });
    setFormMode("create");
    setSuccess("");
  }

  function openEdit(row: User) {
    const adminFull = row.account_type === "admin" && (row.custom_permissions == null);
    setCurrent(row);
    setForm({
      rut: row.rut || "",
      password: "",
      confirm: "",
      personal_email: row.personal_email || "",
      first_name: row.first_name,
      last_name: row.last_name,
      account_type: row.account_type || "standard",
      role: row.role ? String(row.role) : "",
      employee: row.employee ? String(row.employee) : "",
      is_active: row.is_active,
      full_access: adminFull,
      permissions: adminFull ? fullPermissions() : clonePermissions(row.custom_permissions || row.permissions),
    });
    setFormMode("edit");
    setSuccess("");
  }

  function applyAccountType(account_type: AccountType) {
    setForm((currentForm) => ({
      ...currentForm,
      account_type,
      full_access: account_type === "admin",
      permissions: account_type === "admin" ? fullPermissions() : { dashboard: ["view"] },
    }));
  }

  function applyRole(roleId: string) {
    const role = roles.find((item) => String(item.id) === roleId);
    setForm((currentForm) => {
      if (!role) return { ...currentForm, role: roleId };
      const admin = role.is_admin;
      return {
        ...currentForm,
        role: roleId,
        account_type: admin ? "admin" : currentForm.account_type,
        full_access: admin,
        permissions: admin ? fullPermissions() : clonePermissions(role.permissions),
      };
    });
  }

  function applyEmployee(employeeId: string) {
    const employee = employees.find((item) => String(item.id) === employeeId);
    setForm((currentForm) => ({
      ...currentForm,
      employee: employeeId,
      first_name: employee?.first_name || currentForm.first_name,
      last_name: employee?.last_name || currentForm.last_name,
      personal_email: employee?.email || currentForm.personal_email,
      rut: employee?.rut || (employeeId ? "" : currentForm.rut),
    }));
  }

  function toggleModule(module: string, enabled: boolean) {
    setForm((currentForm) => {
      const permissions = clonePermissions(currentForm.permissions);
      if (enabled) permissions[module as keyof Permissions] = ["view"];
      else delete permissions[module as keyof Permissions];
      return { ...currentForm, full_access: false, permissions };
    });
  }

  function toggleAction(module: string, action: ActionKey, enabled: boolean) {
    setForm((currentForm) => {
      const permissions = clonePermissions(currentForm.permissions);
      const currentActions = new Set(permissions[module as keyof Permissions] || []);
      if (enabled) {
        currentActions.add("view");
        currentActions.add(action);
      } else if (action === "view") {
        currentActions.clear();
      } else {
        currentActions.delete(action);
      }
      if (currentActions.size) permissions[module as keyof Permissions] = ACTION_OPTIONS.map((item) => item.key).filter((item) => currentActions.has(item));
      else delete permissions[module as keyof Permissions];
      return { ...currentForm, full_access: false, permissions };
    });
  }

  async function copyUsername(username: string) {
    try {
      await navigator.clipboard.writeText(username);
      setCopied(username);
      setSuccess(`RUT ${username} copiado.`);
    } catch {
      setError("No se pudo copiar el RUT.");
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (formMode === "create") {
        if (form.password !== form.confirm) {
          throw new Error("Las contraseñas no coinciden.");
        }
        if (form.password.length < 10) {
          throw new Error("La contraseña debe tener al menos 10 caracteres.");
        }
      }
      const payload = {
        rut: form.rut,
        personal_email: form.personal_email,
        first_name: form.first_name,
        last_name: form.last_name,
        account_type: form.account_type,
        role: form.role ? Number(form.role) : null,
        employee: form.employee ? Number(form.employee) : null,
        is_active: form.is_active,
        full_access: form.account_type === "admin" && form.full_access,
        permissions: form.account_type === "admin" && form.full_access ? null : form.permissions,
        send_invite: false,
        ...(formMode === "create" ? { password: form.password } : {}),
      };
      if (formMode === "create") {
        const created = await api<User>("/api/users/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setSuccess(`Cuenta ${created.code} creada. Ingreso con RUT ${created.rut || form.rut}. Estado: ${accountStatus(created)}.`);
      } else if (current) {
        await api(`/api/users/${current.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
        setSuccess(`Permisos actualizados para ${form.rut || current.rut || current.code}.`);
      }
      setFormMode(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el usuario.");
    } finally {
      setSaving(false);
    }
  }

  async function resetCredentials(event: FormEvent) {
    event.preventDefault();
    if (!pendingReset) return;
    if (resetPassword !== resetConfirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    try {
      await api(`/api/users/${pendingReset.id}/reset-credentials/`, {
        method: "POST",
        body: JSON.stringify({ password: resetPassword }),
      });
      setSuccess(`Contraseña actualizada para ${loginLabel(pendingReset)}. Se conservaron roles y permisos.`);
      setPendingReset(null);
      setResetPassword("");
      setResetConfirm("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron restablecer las credenciales.");
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {embedded ? (
          <p className="text-sm font-semibold text-sea">Usuarios, roles y permisos</p>
        ) : (
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Sistema</p>
            <h1 className="mt-1 text-3xl font-bold text-navy">Usuarios y permisos</h1>
          </div>
        )}
        {can("users", "create") && (
          <button className="inline-flex items-center gap-2 rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-sea" onClick={openCreate}>
            <Plus size={16} /> Nueva cuenta
          </button>
        )}
      </div>

      <p className="max-w-3xl text-sm text-[#5b717a]">
        El ingreso al portal se hace con el RUT y la contraseña definida al crear la cuenta.
      </p>

      <div className="rounded-3xl border border-[#d7e3ea] bg-white p-4 shadow-sm">
        <label className="relative block max-w-xl">
          <Search size={16} className="absolute left-3 top-3.5 text-[#5b717a]" />
          <input className="w-full rounded-xl border border-[#d7e3ea] bg-white py-3 pl-9 pr-4 outline-none focus:border-aqua" placeholder="Buscar por ID, RUT o nombre" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>

      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-3xl border border-[#d7e3ea] bg-white p-5 text-sm text-[#5b717a]">
            <p className="font-semibold text-navy">Sin registros para mostrar</p>
            <p className="mt-1">No hay usuarios habilitados.</p>
          </div>
        ) : filtered.map((row) => (
          <article key={row.id} className="rounded-3xl border border-[#d7e3ea] bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-navy">{row.code}</p>
                <p className="mt-1 text-sm">{loginLabel(row)}</p>
                <p className="mt-1 text-xs text-[#5b717a]">{row.employee_name || "Sin trabajador"} · {row.account_type_label || row.role_name}</p>
              </div>
              <Badge tone={!row.is_active ? "danger" : row.must_set_password ? "warning" : "success"}>{accountStatus(row)}</Badge>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {can("users", "edit") && <button className="rounded-full border border-[#d7e3ea] px-3 py-2 text-sm font-bold text-navy" onClick={() => openEdit(row)}>Editar permisos</button>}
              {can("users", "edit") && <button className="rounded-full border border-[#d7e3ea] px-3 py-2 text-sm font-bold text-navy" onClick={() => { setPendingReset(row); setResetPassword(""); setResetConfirm(""); }}>Restablecer contraseña</button>}
            </div>
          </article>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-3xl border border-[#d7e3ea] bg-white md:block">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-foam text-sea">
            <tr>
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">RUT</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Trabajador</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td className="px-4 py-8 text-[#5b717a]" colSpan={6}>No hay usuarios habilitados.</td></tr>
            ) : filtered.map((row) => (
              <tr key={row.id} className="border-t border-[#eef3f6] hover:bg-foam">
                <td className="px-4 py-3 font-semibold text-navy">{row.code}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span>{loginLabel(row)}</span>
                    {row.rut && (
                      <button className="rounded-full p-1.5 text-sea hover:bg-foam" title="Copiar RUT" onClick={() => copyUsername(row.rut || "")}>
                        <Copy size={14} />
                      </button>
                    )}
                    {copied === row.rut && <span className="text-xs text-emerald-700">Copiado</span>}
                  </div>
                </td>
                <td className="px-4 py-3">{row.account_type_label || row.role_name}</td>
                <td className="px-4 py-3">{row.employee_name || "—"}</td>
                <td className="px-4 py-3">
                  <Badge tone={!row.is_active ? "danger" : row.must_set_password ? "warning" : "success"}>{accountStatus(row)}</Badge>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {can("users", "edit") && (
                      <button className="rounded-full p-2 text-sea hover:bg-foam" title="Editar permisos" onClick={() => openEdit(row)}><Pencil size={16} /></button>
                    )}
                    {can("users", "edit") && (
                      <button className="rounded-full px-3 py-1 text-xs font-bold text-sea hover:bg-foam" onClick={() => { setPendingReset(row); setResetPassword(""); setResetConfirm(""); }}>Restablecer contraseña</button>
                    )}
                    {can("users", "delete") && (
                      <button className="rounded-full p-2 text-red-700 hover:bg-red-50" title="Desactivar" onClick={() => setPendingDelete(row)}><Trash2 size={16} /></button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {formMode && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <form onSubmit={onSubmit} className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <h2 className="text-2xl font-bold text-navy">{formMode === "create" ? "Crear cuenta" : "Editar cuenta y permisos"}</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="grid gap-2 text-sm font-semibold text-sea">Trabajador
                <select className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" value={form.employee} onChange={(event) => applyEmployee(event.target.value)}>
                  <option value="">Sin trabajador asociado</option>
                  {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.code} · {employee.full_name}{employee.rut ? ` · ${employee.rut}` : ""}</option>)}
                </select>
              </label>
              <label className="grid gap-2 text-sm font-semibold text-sea">Tipo de usuario
                <select className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" value={form.account_type} onChange={(event) => applyAccountType(event.target.value as AccountType)}>
                  <option value="admin">Usuario administrador</option>
                  <option value="standard">Usuario estándar</option>
                </select>
              </label>
              <label className="grid gap-2 text-sm font-semibold text-sea">Nombres
                <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" value={form.first_name} onChange={(event) => setForm({ ...form, first_name: event.target.value })} />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-sea">Apellidos
                <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" value={form.last_name} onChange={(event) => setForm({ ...form, last_name: event.target.value })} />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-sea">RUT de acceso
                <div className="flex gap-2">
                  <input
                    className="w-full rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink"
                    value={form.rut}
                    required={formMode === "create"}
                    placeholder="12.345.678-9"
                    onChange={(event) => setForm({ ...form, rut: sanitizeRutInput(event.target.value) })}
                  />
                  {form.rut && (
                    <button type="button" className="rounded-full border border-[#d7e3ea] px-3 text-sm font-bold text-navy" onClick={() => copyUsername(form.rut)}>Copiar</button>
                  )}
                </div>
                <span className="font-medium text-[#5b717a]">Este RUT es el usuario para ingresar al portal.</span>
              </label>
              {formMode === "create" && (
                <>
                  <label className="grid gap-2 text-sm font-semibold text-sea">Contraseña
                    <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" type="password" minLength={10} required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
                  </label>
                  <label className="grid gap-2 text-sm font-semibold text-sea">Confirmar contraseña
                    <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" type="password" minLength={10} required value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} />
                  </label>
                </>
              )}
              <label className="grid gap-2 text-sm font-semibold text-sea">Plantilla de rol
                <select className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" value={form.role} onChange={(event) => applyRole(event.target.value)}>
                  <option value="">Sin plantilla</option>
                  {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </select>
              </label>
            </div>

            <div className="mt-6 rounded-3xl border border-[#d7e3ea] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Acceso</p>
                  <h3 className="text-xl font-bold text-navy">Permisos de acceso</h3>
                </div>
                {form.account_type === "admin" && (
                  <label className="flex items-center gap-2 text-sm font-semibold text-sea">
                    <input type="checkbox" checked={form.full_access} onChange={(event) => setForm({ ...form, full_access: event.target.checked, permissions: event.target.checked ? fullPermissions() : form.permissions })} />
                    Acceso administrativo general
                  </label>
                )}
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-foam text-sea">
                    <tr>
                      <th className="px-3 py-2">Módulo</th>
                      {ACTION_OPTIONS.map((action) => <th key={action.key} className="px-3 py-2">{action.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {ACCESS_MODULES.map((item) => {
                      const actions = form.permissions[item.module] || [];
                      const enabled = actions.includes("view");
                      return (
                        <tr key={item.key} className="border-t border-[#eef3f6]">
                          <td className="px-3 py-2">
                            <label className="flex items-center gap-2 font-semibold text-navy">
                              <input type="checkbox" checked={enabled} disabled={form.full_access} onChange={(event) => toggleModule(item.module, event.target.checked)} />
                              {item.label}
                            </label>
                          </td>
                          {ACTION_OPTIONS.map((action) => (
                            <td key={action.key} className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={actions.includes(action.key)}
                                disabled={form.full_access}
                                onChange={(event) => toggleAction(item.module, action.key, event.target.checked)}
                              />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <label className="mt-4 flex items-center gap-2 text-sm font-semibold text-sea">
              <input type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} />
              Cuenta activa
            </label>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy" onClick={() => setFormMode(null)}>Cancelar</button>
              <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" disabled={saving}>{saving ? "Guardando…" : formMode === "create" ? "Crear cuenta" : "Guardar permisos"}</button>
            </div>
          </form>
        </div>
      )}

      {pendingReset && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <form onSubmit={resetCredentials} className="w-full max-w-md rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">Restablecer contraseña</h2>
            <p className="mt-2 text-sm text-[#5b717a]">Define una nueva contraseña para {loginLabel(pendingReset)}. El RUT de ingreso se mantiene.</p>
            <label className="mt-4 grid gap-2 text-sm font-semibold text-sea">Nueva contraseña
              <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" type="password" minLength={10} required value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} />
            </label>
            <label className="mt-3 grid gap-2 text-sm font-semibold text-sea">Confirmar contraseña
              <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" type="password" minLength={10} required value={resetConfirm} onChange={(event) => setResetConfirm(event.target.value)} />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold" onClick={() => setPendingReset(null)}>Cancelar</button>
              <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white">Guardar contraseña</button>
            </div>
          </form>
        </div>
      )}

      {pendingDelete && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">Desactivar cuenta</h2>
            <p className="mt-2 text-sm text-[#5b717a]">Se desactivará {loginLabel(pendingDelete)}. El registro y la auditoría se conservan.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold" onClick={() => setPendingDelete(null)}>Cancelar</button>
              <button
                className="rounded-full bg-red-700 px-4 py-2 text-sm font-bold text-white"
                onClick={async () => {
                  try {
                    await api(`/api/users/${pendingDelete.id}/`, { method: "DELETE" });
                    setSuccess(`Cuenta ${loginLabel(pendingDelete)} desactivada.`);
                    setPendingDelete(null);
                    await load();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "No se pudo desactivar la cuenta.");
                  }
                }}
              >
                Desactivar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
