import { Copy, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, apiList } from "../api";
import { ACCESS_MODULES, ACTION_OPTIONS, fullPermissions } from "../access";
import { useAuth } from "../auth";
import { Badge } from "../components/ui/badge";
import { invitationMailto, invitationText, type InviteDraft } from "../inviteMail";
import type { AccountType, ActionKey, Permissions, User } from "../types";

type Role = { id: number; code: string; name: string; is_admin: boolean; permissions: Permissions };
type Employee = { id: number; code: string; full_name: string; first_name: string; last_name: string; email: string };
type FormState = {
  email: string;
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
  email: "",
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
  return row.account_status || (!row.is_active ? "Inactivo" : row.must_set_password ? "Pendiente de activación" : "Activo");
}

function inviteFailureMessage(reason: string | undefined, destination: string, activationUrl?: string) {
  if (reason === "smtp_not_configured") {
    return `La invitación para ${destination || "el correo personal"} quedó lista. Ábrela en tu correo o comparte este enlace de activación: ${activationUrl || ""}`;
  }
  if (reason === "missing_destination") {
    return `No hay correo personal para enviar la invitación. Comparte este enlace de activación: ${activationUrl || ""}`;
  }
  return `No se pudo enviar el correo a ${destination || "el correo personal"}. Comparte este enlace de activación: ${activationUrl || ""}`;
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
  const [copied, setCopied] = useState("");
  const [smtpConfigured, setSmtpConfigured] = useState(true);
  const [inviteDraft, setInviteDraft] = useState<InviteDraft | null>(null);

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
      try {
        const mail = await api<{ smtp_configured: boolean }>("/api/mail-status/");
        setSmtpConfigured(mail.smtp_configured);
      } catch {
        setSmtpConfigured(false);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar usuarios.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (!text) return true;
      return [row.code, row.email, row.personal_email, row.first_name, row.last_name, row.account_type_label, row.role_name, row.employee_name, accountStatus(row)]
        .join(" ")
        .toLowerCase()
        .includes(text);
    });
  }, [rows, query]);

  async function previewUsername(employeeId: string, firstName: string, lastName: string) {
    if (!employeeId && !firstName.trim()) {
      setForm((currentForm) => ({ ...currentForm, email: "" }));
      return;
    }
    const params = new URLSearchParams();
    if (firstName.trim() || lastName.trim()) {
      params.set("first_name", firstName);
      params.set("last_name", lastName);
    } else if (employeeId) {
      params.set("employee", employeeId);
    }
    try {
      const preview = await api<{ username: string; personal_email?: string }>(`/api/users/institutional-username/?${params.toString()}`);
      setForm((currentForm) => ({
        ...currentForm,
        email: preview.username,
        personal_email: currentForm.personal_email || preview.personal_email || currentForm.personal_email,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar el usuario institucional.");
    }
  }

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
      email: row.email,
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
      email: employeeId ? currentForm.email : "",
    }));
    if (formMode === "create" && employeeId) {
      previewUsername(employeeId, employee?.first_name || "", employee?.last_name || "");
    }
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
      setSuccess(`Usuario ${username} copiado.`);
    } catch {
      setError("No se pudo copiar el usuario.");
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        email: form.employee && formMode === "create" ? undefined : form.email,
        personal_email: form.personal_email,
        first_name: form.first_name,
        last_name: form.last_name,
        account_type: form.account_type,
        role: form.role ? Number(form.role) : null,
        employee: form.employee ? Number(form.employee) : null,
        is_active: form.is_active,
        full_access: form.account_type === "admin" && form.full_access,
        permissions: form.account_type === "admin" && form.full_access ? null : form.permissions,
        send_invite: formMode === "create",
      };
      if (formMode === "create") {
        const created = await api<User & { invite_sent?: boolean; activation_url?: string; invite_email?: string; invite_reason?: string }>("/api/users/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        const destination = created.invite_email || created.personal_email || "";
        setInviteDraft(
          created.invite_sent || !destination || !created.activation_url
            ? null
            : { to: destination, username: created.email, activationUrl: created.activation_url },
        );
        setSuccess(
          created.invite_sent
            ? `Cuenta ${created.code} creada. Usuario ${created.email}. Estado: ${accountStatus(created)}. Invitación enviada a ${destination}.`
            : `Cuenta ${created.code} creada. Usuario ${created.email}. Estado: ${accountStatus(created)}. ${inviteFailureMessage(created.invite_reason, destination, created.activation_url)}`,
        );
      } else if (current) {
        await api(`/api/users/${current.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
        setSuccess(`Permisos actualizados para ${form.email}.`);
      }
      setFormMode(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el usuario.");
    } finally {
      setSaving(false);
    }
  }

  async function resendInvite(row: User) {
    try {
      const result = await api<{ invite_sent: boolean; activation_url: string; invite_email?: string; invite_reason?: string }>(`/api/users/${row.id}/invite/`, { method: "POST" });
      const destination = result.invite_email || row.personal_email || "";
      setInviteDraft(
        result.invite_sent || !destination
          ? null
          : { to: destination, username: row.email, activationUrl: result.activation_url },
      );
      setSuccess(result.invite_sent ? `Invitación reenviada a ${destination || row.email}.` : inviteFailureMessage(result.invite_reason, destination, result.activation_url));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo reenviar la invitación.");
    }
  }

  async function resetCredentials(row: User) {
    try {
      const result = await api<{ invite_sent: boolean; activation_url: string; invite_email?: string; invite_reason?: string; user: User }>(`/api/users/${row.id}/reset-credentials/`, { method: "POST" });
      const destination = result.invite_email || row.personal_email || "";
      setInviteDraft(
        result.invite_sent || !destination
          ? null
          : { to: destination, username: row.email, activationUrl: result.activation_url },
      );
      setSuccess(
        result.invite_sent
          ? `Credenciales restablecidas para ${row.email}. Se conservaron roles y permisos. Invitación enviada a ${destination}.`
          : `Credenciales restablecidas para ${row.email}. Se conservaron roles y permisos. ${inviteFailureMessage(result.invite_reason, destination, result.activation_url)}`,
      );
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
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Administración</p>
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
        El usuario institucional es el nombre de ingreso al portal. No crea una casilla de correo. La invitación se envía al correo personal del trabajador.
      </p>
      {!smtpConfigured && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          El envío automático de invitaciones no está activo. Puedes abrir la invitación en tu propio correo y enviarla al trabajador, o compartir el enlace de activación.
        </p>
      )}

      <div className="rounded-3xl border border-[#d7e3ea] bg-white p-4 shadow-sm">
        <label className="relative block max-w-xl">
          <Search size={16} className="absolute left-3 top-3.5 text-[#5b717a]" />
          <input className="w-full rounded-xl border border-[#d7e3ea] bg-white py-3 pl-9 pr-4 outline-none focus:border-aqua" placeholder="Buscar por ID, usuario, correo personal o nombre" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>

      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
      {inviteDraft && (
        <div className="flex flex-wrap gap-2">
          <a className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" href={invitationMailto(inviteDraft)}>Abrir invitación en mi correo</a>
          <button
            type="button"
            className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy"
            onClick={() => navigator.clipboard.writeText(invitationText(inviteDraft)).then(() => setSuccess(`Invitación copiada para ${inviteDraft.to}.`)).catch(() => setError("No se pudo copiar la invitación."))}
          >
            Copiar invitación
          </button>
        </div>
      )}
      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-3xl border border-[#d7e3ea] bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-foam text-sea">
            <tr>
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">Usuario institucional</th>
              <th className="px-4 py-3">Correo personal</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Trabajador</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td className="px-4 py-8 text-[#5b717a]" colSpan={7}>No hay usuarios habilitados.</td></tr>
            ) : filtered.map((row) => (
              <tr key={row.id} className="border-t border-[#eef3f6] hover:bg-foam">
                <td className="px-4 py-3 font-semibold text-navy">{row.code}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span>{row.email}</span>
                    <button className="rounded-full p-1.5 text-sea hover:bg-foam" title="Copiar usuario" onClick={() => copyUsername(row.email)}>
                      <Copy size={14} />
                    </button>
                    {copied === row.email && <span className="text-xs text-emerald-700">Copiado</span>}
                  </div>
                </td>
                <td className="px-4 py-3">{row.personal_email || "—"}</td>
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
                    {can("users", "edit") && row.must_set_password && (
                      <button className="rounded-full px-3 py-1 text-xs font-bold text-sea hover:bg-foam" onClick={() => resendInvite(row)}>Reenviar invitación</button>
                    )}
                    {can("users", "edit") && row.must_set_password && row.personal_email && (
                      <button className="rounded-full px-3 py-1 text-xs font-bold text-sea hover:bg-foam" onClick={() => resendInvite(row)}>Enviar desde mi correo</button>
                    )}
                    {can("users", "edit") && (
                      <button className="rounded-full px-3 py-1 text-xs font-bold text-sea hover:bg-foam" onClick={() => resetCredentials(row)}>Restablecer credenciales</button>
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
                  {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.code} · {employee.full_name}</option>)}
                </select>
              </label>
              <label className="grid gap-2 text-sm font-semibold text-sea">Tipo de usuario
                <select className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" value={form.account_type} onChange={(event) => applyAccountType(event.target.value as AccountType)}>
                  <option value="admin">Usuario administrador</option>
                  <option value="standard">Usuario estándar</option>
                </select>
              </label>
              <label className="grid gap-2 text-sm font-semibold text-sea">Nombres
                <input
                  className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink"
                  value={form.first_name}
                  onChange={(event) => {
                    const first_name = event.target.value;
                    setForm({ ...form, first_name });
                    if (formMode === "create" && form.employee) previewUsername(form.employee, first_name, form.last_name);
                  }}
                />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-sea">Apellidos
                <input
                  className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink"
                  value={form.last_name}
                  onChange={(event) => {
                    const last_name = event.target.value;
                    setForm({ ...form, last_name });
                    if (formMode === "create" && form.employee) previewUsername(form.employee, form.first_name, last_name);
                  }}
                />
              </label>
              {form.employee || formMode === "edit" ? (
                <label className="grid gap-2 text-sm font-semibold text-sea">Usuario institucional
                  <div className="flex gap-2">
                    <input className="w-full rounded-xl border border-[#d7e3ea] bg-foam px-3 py-2.5 font-medium text-ink" value={form.email} readOnly />
                    {form.email && (
                      <button type="button" className="rounded-full border border-[#d7e3ea] px-3 text-sm font-bold text-navy" onClick={() => copyUsername(form.email)}>Copiar</button>
                    )}
                  </div>
                  <span className="font-medium text-[#5b717a]">Se genera con el nombre y apellido. No es una casilla de correo.</span>
                </label>
              ) : (
                <label className="grid gap-2 text-sm font-semibold text-sea">Correo de acceso
                  <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
                </label>
              )}
              <label className="grid gap-2 text-sm font-semibold text-sea">Correo personal para la invitación
                <input className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink" type="email" value={form.personal_email} onChange={(event) => setForm({ ...form, personal_email: event.target.value })} />
              </label>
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
              <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" disabled={saving}>{saving ? "Guardando…" : formMode === "create" ? "Crear e invitar" : "Guardar permisos"}</button>
            </div>
          </form>
        </div>
      )}

      {pendingDelete && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">Desactivar cuenta</h2>
            <p className="mt-2 text-sm text-[#5b717a]">Se desactivará {pendingDelete.email}. El registro y la auditoría se conservan.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold" onClick={() => setPendingDelete(null)}>Cancelar</button>
              <button
                className="rounded-full bg-red-700 px-4 py-2 text-sm font-bold text-white"
                onClick={async () => {
                  try {
                    await api(`/api/users/${pendingDelete.id}/`, { method: "DELETE" });
                    setSuccess(`Cuenta ${pendingDelete.email} desactivada.`);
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
