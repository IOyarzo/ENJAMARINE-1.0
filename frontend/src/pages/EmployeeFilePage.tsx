import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, apiList, getAccess } from "../api";
import { useAuth } from "../auth";
import { SignaturePad } from "../components/SignaturePad";
import { invitationMailto, invitationText, type InviteDraft } from "../inviteMail";

type Employee = Record<string, unknown> & {
  id: number;
  code: string;
  full_name: string;
  rut: string | null;
  email: string;
  phone: string;
  address: string;
  city: string;
  nationality: string;
  birth_date: string | null;
  position: string;
  position_detail: string;
  area: string;
  farm_name: string;
  pontoon_name: string;
  hired_at: string | null;
  status: string;
  notes: string;
  account_id: number | null;
  account_code: string;
  account_email: string;
};

type Contract = {
  id: number;
  code: string;
  version: number;
  previous_contract: number | null;
  previous_contract_code: string;
  kind: string;
  status: string;
  status_label: string;
  start_date: string;
  end_date: string | null;
  position: string;
  duties: string;
  workplace: string;
  schedule: string;
  weekly_hours: string | null;
  salary: string | null;
  sign_status: string;
  document: string | null;
  signed_document: string | null;
  worker_signed_at: string | null;
  company_signed_at: string | null;
  worker_signed_name: string;
  company_signed_name: string;
};

type Annex = { id: number; code: string; contract: number; contract_code: string; title: string; start_date: string | null; detail: string; sign_status: string; document: string | null };
type Signature = { id: number; code: string; contract_code: string; party_label: string; signer_name: string; signer_email: string; method_label: string; status: string; status_label: string; requested_at: string; signed_at: string | null; notes: string };
type DocumentRow = { id: number; code: string; title: string; category: string; file: string; uploaded_at: string };
type HistoryRow = { id: number; code: string; event: string; detail: string; happened_at: string; created_by?: number };
type Payslip = { id: number; code: string; period_name: string; base_salary: string; net_pay: string };
type Account = { id: number; code: string; email: string; personal_email?: string; role_name: string; is_active: boolean; must_set_password?: boolean; account_status?: string };
type Role = { id: number; name: string };
type FilePayload = {
  employee: Employee;
  account: Account | null;
  documents: DocumentRow[];
  history: HistoryRow[];
  contracts: Contract[];
  annexes: Annex[];
  signatures: Signature[];
  payslips: Payslip[];
  contracted_salary: string | null;
  signature_provider: { configured: boolean; provider_name: string; legal_note: string; available: { key: string; name: string; note: string }[] };
};

const TABS = [
  { id: "datos", label: "Datos personales" },
  { id: "laboral", label: "Información laboral" },
  { id: "contratos", label: "Contratos" },
  { id: "anexos", label: "Anexos" },
  { id: "firmas", label: "Firmas y documentos" },
  { id: "historial", label: "Historial" },
];

const STATUS_LABEL: Record<string, string> = {
  active: "Activo",
  leave: "Licencia",
  suspended: "Suspendido",
  ended: "Desvinculado",
  draft: "Borrador",
  pending_signature: "Pendiente de firma",
  signed: "Firmado",
  expiring: "Próximo a vencer",
  expired: "Vencido",
};

function money(value: string | null | undefined) {
  if (!value) return "No informada";
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(Number(value));
}

async function openAuthorized(path: string) {
  const token = getAccess();
  const response = await fetch(path, { cache: "no-store", headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error("No se pudo abrir el documento.");
  const blob = await response.blob();
  window.open(URL.createObjectURL(blob), "_blank");
}

export function EmployeeFilePage() {
  const { id } = useParams();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((item) => item.id === params.get("tab")) ? String(params.get("tab")) : "datos";
  const [data, setData] = useState<FilePayload | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [users, setUsers] = useState<Account[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [signTarget, setSignTarget] = useState<{ contract: Contract; party: "worker" | "company" } | null>(null);
  const [signature, setSignature] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Contract | null>(null);
  const [inviteDraft, setInviteDraft] = useState<InviteDraft | null>(null);

  async function load() {
    try {
      setData(await api<FilePayload>(`/api/employees/${id}/file/`));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar la ficha.");
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  useEffect(() => {
    if (!can("users", "view")) return;
    apiList<Role>("/api/roles/").then(setRoles).catch(() => setRoles([]));
    apiList<Account>("/api/users/").then(setUsers).catch(() => setUsers([]));
  }, [can]);

  const employee = data?.employee;
  const currentContract = useMemo(
    () => data?.contracts.find((item) => ["active", "expiring", "signed"].includes(item.status)) || data?.contracts[0],
    [data],
  );

  async function saveEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    const form = new FormData(event.currentTarget);
    const payload: Record<string, string> = {};
    form.forEach((value, key) => {
      if (String(value).trim()) payload[key] = String(value);
    });
    setSaving(true);
    try {
      await api(`/api/employees/${employee.id}/`, { method: "PATCH", body: JSON.stringify(payload) });
      setSuccess("Ficha actualizada.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la ficha.");
    } finally {
      setSaving(false);
    }
  }

  async function createContract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload: Record<string, string | number> = { employee: employee.id, status: "draft" };
    form.forEach((value, key) => {
      if (key !== "document" && String(value).trim()) payload[key] = String(value);
    });
    setSaving(true);
    try {
      const created = await api<Contract>("/api/contracts/", { method: "POST", body: JSON.stringify(payload) });
      const file = form.get("document");
      if (file instanceof File && file.size > 0) {
        const upload = new FormData();
        upload.append("document", file);
        await api(`/api/contracts/${created.id}/upload-document/`, { method: "POST", body: upload });
      }
      setSuccess(`Contrato ${created.code} creado.`);
      formElement.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el contrato.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteContract() {
    if (!pendingDelete) return;
    setSaving(true);
    try {
      await api(`/api/contracts/${pendingDelete.id}/`, { method: "DELETE" });
      setSuccess(`Contrato ${pendingDelete.code} dado de baja. El historial se conserva y la ID no se reutilizará.`);
      setPendingDelete(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo dar de baja el contrato.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadContract(contractId: number, file: File, target = "document") {
    const upload = new FormData();
    upload.append("document", file);
    upload.append("target", target);
    await api(`/api/contracts/${contractId}/upload-document/`, { method: "POST", body: upload });
    setSuccess("Documento cargado.");
    await load();
  }

  async function renewContract(event: FormEvent<HTMLFormElement>, contractId: number) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const renewed = await api<Contract>(`/api/contracts/${contractId}/renew/`, {
        method: "POST",
        body: JSON.stringify({
          start_date: form.get("start_date"),
          end_date: form.get("end_date") || null,
          kind: form.get("kind"),
        }),
      });
      setSuccess(`Renovación ${renewed.code} creada.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo renovar el contrato.");
    } finally {
      setSaving(false);
    }
  }

  async function sendForSignature(contractId: number) {
    setSaving(true);
    try {
      await api(`/api/contracts/${contractId}/send-for-signature/`, { method: "POST", body: JSON.stringify({}) });
      setSuccess("Solicitud de firma registrada. Si no hay prestador configurado, quedará pendiente de envío legal.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar a firma.");
    } finally {
      setSaving(false);
    }
  }

  async function submitInternalSign() {
    if (!signTarget || !signature) {
      setError("Dibuja la constancia antes de guardar.");
      return;
    }
    setSaving(true);
    try {
      await api(`/api/contracts/${signTarget.contract.id}/sign/`, {
        method: "POST",
        body: JSON.stringify({ party: signTarget.party, signature, name: signTarget.party === "worker" ? employee?.full_name : undefined }),
      });
      setSignTarget(null);
      setSignature("");
      setSuccess("Constancia interna registrada. No equivale automáticamente a una firma electrónica avanzada.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar la constancia.");
    } finally {
      setSaving(false);
    }
  }

  async function createAnnex(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!(form.get("document") instanceof File) || !(form.get("document") as File).size) form.delete("document");
    if (!String(form.get("start_date") || "").trim()) form.delete("start_date");
    setSaving(true);
    try {
      await api("/api/contract-annexes/", { method: "POST", body: form });
      setSuccess("Anexo registrado.");
      formElement.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el anexo.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    form.set("employee", String(employee.id));
    setSaving(true);
    try {
      await api("/api/employee-documents/", { method: "POST", body: form });
      setSuccess("Documento asociado a la ficha.");
      formElement.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el documento.");
    } finally {
      setSaving(false);
    }
  }

  async function addHistory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    try {
      await api("/api/employment-history/", {
        method: "POST",
        body: JSON.stringify({
          employee: employee.id,
          event: form.get("event"),
          happened_at: form.get("happened_at"),
          detail: form.get("detail"),
        }),
      });
      setSuccess("Historial registrado.");
      formElement.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el historial.");
    } finally {
      setSaving(false);
    }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const result = await api<{ account: Account & { activation_url?: string; invite_sent?: boolean; invite_email?: string; invite_reason?: string } }>(`/api/employees/${employee.id}/account/`, {
        method: "POST",
        body: JSON.stringify({
          personal_email: form.get("personal_email"),
          role: form.get("role") ? Number(form.get("role")) : null,
          account_type: "standard",
        }),
      });
      const status = result.account.account_status || (result.account.must_set_password ? "Pendiente de activación" : "Activo");
      const destination = result.account.invite_email || result.account.personal_email || employee.email || "";
      setInviteDraft(
        result.account.invite_sent || !destination || !result.account.activation_url
          ? null
          : { to: destination, username: result.account.email, activationUrl: result.account.activation_url },
      );
      const fail = result.account.invite_reason === "smtp_not_configured"
        ? `El envío automático no está activo. Puedes abrir la invitación en tu correo para ${destination}.`
        : `Enlace: ${result.account.activation_url}`;
      setSuccess(
        result.account.invite_sent
          ? `Cuenta ${result.account.code} creada. Usuario ${result.account.email}. Estado: ${status}. Invitación enviada a ${destination}.`
          : `Cuenta ${result.account.code} creada. Usuario ${result.account.email}. Estado: ${status}. ${fail}`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cuenta.");
    } finally {
      setSaving(false);
    }
  }

  async function linkAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await api(`/api/employees/${employee.id}/account/`, { method: "POST", body: JSON.stringify({ user: Number(form.get("user")) }) });
      setSuccess("Cuenta vinculada al trabajador.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo vincular la cuenta.");
    } finally {
      setSaving(false);
    }
  }

  if (error && !data) return <p className="text-red-700">{error}</p>;
  if (!data || !employee) return <p className="text-[#5b717a]">Cargando ficha…</p>;

  return (
    <div className="grid gap-5">
      <div>
        <Link to="/personal" className="text-sm font-semibold text-sea">Volver a Gestión de Personal</Link>
        <p className="mt-3 text-xs font-bold uppercase tracking-[0.18em] text-aqua">{employee.code}</p>
        <h1 className="mt-1 text-3xl font-bold text-navy">{employee.full_name}</h1>
        <p className="mt-2 text-sm text-[#5b717a]">
          {employee.rut || "Sin RUT"} · {employee.position || "Sin cargo"} · {STATUS_LABEL[employee.status] || employee.status}
        </p>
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
      <ol className="grid gap-2 rounded-3xl border border-[#d7e3ea] bg-white p-4 shadow-sm md:grid-cols-2 xl:grid-cols-4">
        {[
          { id: "datos", label: "1. Ficha creada", done: true },
          { id: "laboral", label: "2. Datos personales y laborales", done: Boolean(employee.rut && employee.position) },
          { id: "contratos", label: "3. Contrato y documentos", done: data.contracts.length > 0 },
          { id: "firmas", label: "4. Firmas", done: data.signatures.some((item) => item.status === "signed") || data.contracts.some((item) => item.sign_status === "signed") },
          { id: "laboral", label: "5. Cuenta de portal", done: Boolean(data.account) },
          { id: "laboral", label: "6. Usuario, rol y permisos", done: Boolean(data.account?.email && data.account.role_name) },
          { id: "laboral", label: "7. Invitación de activación", done: Boolean(data.account && !data.account.must_set_password) },
        ].map((step) => (
          <li key={step.label}>
            <button className={`w-full rounded-2xl px-3 py-2 text-left text-sm font-semibold ${step.done ? "bg-emerald-50 text-emerald-800" : "bg-foam text-sea"}`} onClick={() => setParams({ tab: step.id })}>
              {step.label}
              <span className="mt-1 block text-xs font-medium">{step.done ? "Completado" : "Pendiente · continuar"}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={`rounded-full px-4 py-2 text-sm font-bold ${item.id === tab ? "bg-navy text-white" : "border border-[#d7e3ea] bg-white text-navy"}`}
            onClick={() => setParams({ tab: item.id })}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "datos" && (
        <form className="grid gap-5 rounded-3xl border border-[#d7e3ea] bg-white p-5 shadow-sm" onSubmit={saveEmployee}>
          <section className="grid gap-3 rounded-2xl bg-foam/70 p-4 md:grid-cols-2">
            <h2 className="text-sm font-bold text-navy md:col-span-2">Identificación</h2>
            <label className="grid gap-1 text-sm">RUT<input name="rut" defaultValue={employee.rut || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Nombres<input name="first_name" defaultValue={String(employee.first_name || "")} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Apellidos<input name="last_name" defaultValue={String(employee.last_name || "")} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Nacionalidad<input name="nationality" defaultValue={employee.nationality || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Fecha de nacimiento<input type="date" name="birth_date" defaultValue={employee.birth_date || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
          </section>
          <section className="grid gap-3 rounded-2xl bg-foam/70 p-4 md:grid-cols-2">
            <h2 className="text-sm font-bold text-navy md:col-span-2">Contacto</h2>
            <label className="grid gap-1 text-sm">Correo<input type="email" name="email" defaultValue={employee.email || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Teléfono<input name="phone" defaultValue={employee.phone || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Domicilio<input name="address" defaultValue={employee.address || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Ciudad<input name="city" defaultValue={employee.city || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
          </section>
          {can("hr", "edit") && <button className="rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white md:col-span-2" disabled={saving}>Guardar datos personales</button>}
        </form>
      )}

      {tab === "laboral" && (
        <div className="grid gap-5">
          <form className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-5 md:grid-cols-2" onSubmit={saveEmployee}>
            <label className="grid gap-1 text-sm">Cargo<input name="position" defaultValue={employee.position || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Área<input name="area" defaultValue={employee.area || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm md:col-span-2">Funciones<textarea name="position_detail" defaultValue={employee.position_detail || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Fecha de ingreso<input type="date" name="hired_at" defaultValue={employee.hired_at || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Estado laboral
              <select name="status" defaultValue={employee.status} className="rounded-xl border border-[#d7e3ea] px-3 py-2">
                <option value="active">Activo</option>
                <option value="leave">Licencia</option>
                <option value="suspended">Suspendido</option>
                <option value="ended">Desvinculado</option>
              </select>
            </label>
            <p className="text-sm text-[#5b717a] md:col-span-2">Centro: {employee.farm_name || "Sin centro"} · Pontón: {employee.pontoon_name || "Sin pontón"}</p>
            {can("hr", "edit") && <button className="rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white md:col-span-2" disabled={saving}>Guardar información laboral</button>}
          </form>
          <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5">
            <h2 className="text-lg font-bold text-navy">Cuenta del portal</h2>
            {data.account ? (
              <div className="mt-3 grid gap-2 text-sm text-[#5b717a]">
                <p>{data.account.code} · {data.account.role_name || "Sin perfil"} · {data.account.account_status || (!data.account.is_active ? "Inactivo" : data.account.must_set_password ? "Pendiente de activación" : "Activo")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-navy">{data.account.email}</span>
                  <button type="button" className="rounded-full border border-[#d7e3ea] px-3 py-1 text-xs font-bold text-navy" onClick={() => navigator.clipboard.writeText(data.account!.email).then(() => setSuccess(`Usuario ${data.account!.email} copiado.`)).catch(() => setError("No se pudo copiar el usuario."))}>Copiar usuario</button>
                </div>
                <p>Correo personal para invitaciones: {data.account.personal_email || employee.email || "No informado"}</p>
                <p>El usuario institucional es el acceso al portal. No es una casilla de correo.</p>
                {can("users", "edit") && (
                  <div className="flex flex-wrap gap-2">
                    {data.account.must_set_password && (
                      <button type="button" className="rounded-full border border-[#d7e3ea] px-3 py-2 text-sm font-bold text-navy" onClick={async () => {
                        try {
                          const result = await api<{ invite_sent: boolean; activation_url: string; invite_email?: string }>(`/api/users/${data.account!.id}/invite/`, { method: "POST" });
                          const destination = result.invite_email || data.account!.personal_email || employee.email || "";
                          setInviteDraft(result.invite_sent || !destination ? null : { to: destination, username: data.account!.email, activationUrl: result.activation_url });
                          setSuccess(result.invite_sent ? `Invitación reenviada a ${destination}.` : `Invitación lista para ${destination}. Ábrela en tu correo o comparte el enlace.`);
                          await load();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "No se pudo reenviar la invitación.");
                        }
                      }}>Reenviar invitación</button>
                    )}
                    <button type="button" className="rounded-full border border-[#d7e3ea] px-3 py-2 text-sm font-bold text-navy" onClick={async () => {
                      try {
                        const result = await api<{ invite_sent: boolean; activation_url: string; invite_email?: string }>(`/api/users/${data.account!.id}/reset-credentials/`, { method: "POST" });
                        const destination = result.invite_email || data.account!.personal_email || employee.email || "";
                        setInviteDraft(result.invite_sent || !destination ? null : { to: destination, username: data.account!.email, activationUrl: result.activation_url });
                        setSuccess(result.invite_sent ? `Credenciales restablecidas. Se conservaron roles y permisos. Invitación enviada a ${destination}.` : `Credenciales restablecidas. Invitación lista para ${destination}.`);
                        await load();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "No se pudieron restablecer las credenciales.");
                      }
                    }}>Restablecer credenciales</button>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-[#5b717a]">Este trabajador aún no tiene cuenta vinculada. El sistema generará el usuario institucional con su nombre y apellido.</p>
            )}
            {!data.account && can("users", "create") && (
              <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={createAccount}>
                <input name="personal_email" type="email" placeholder="Correo personal para la invitación" defaultValue={employee.email || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
                <select name="role" className="rounded-xl border border-[#d7e3ea] px-3 py-2">
                  <option value="">Perfil</option>
                  {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </select>
                <p className="text-sm text-[#5b717a] md:col-span-2">El usuario se generará como nombre.apellido@enjamarine.cl. Si ya existe, se asignará una alternativa disponible. La invitación llega al correo personal, no a una casilla institucional.</p>
                <button className="rounded-full bg-sea px-4 py-2 text-sm font-bold text-white md:col-span-2" disabled={saving}>Crear cuenta e invitación</button>
              </form>
            )}
            {!data.account && can("users", "edit") && (
              <form className="mt-3 grid gap-3 md:grid-cols-[1fr_auto]" onSubmit={linkAccount}>
                <select name="user" required className="rounded-xl border border-[#d7e3ea] px-3 py-2">
                  <option value="">Vincular cuenta existente</option>
                  {users.filter((item) => !item.email || true).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.email}</option>)}
                </select>
                <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy" disabled={saving}>Vincular</button>
              </form>
            )}
          </section>
          <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5">
            <h2 className="text-lg font-bold text-navy">Remuneración</h2>
            <p className="mt-2 text-sm text-[#5b717a]">Remuneración pactada en contrato: {money(data.contracted_salary)}</p>
            <p className="mt-1 text-sm text-[#5b717a]">Las liquidaciones y pagos efectivos se registran en Remuneraciones y no reemplazan el sueldo del contrato.</p>
            {data.payslips.length === 0 ? <p className="mt-3 text-sm text-[#5b717a]">No hay liquidaciones asociadas.</p> : data.payslips.map((slip) => (
              <p key={slip.id} className="mt-2 text-sm">{slip.code} · {slip.period_name} · líquido {money(slip.net_pay)}</p>
            ))}
          </section>
        </div>
      )}

      {tab === "contratos" && (
        <div className="grid gap-5">
          {can("contracts", "create") && (
            <form className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-5 md:grid-cols-2" onSubmit={createContract}>
              <h2 className="text-lg font-bold text-navy md:col-span-2">Nuevo contrato</h2>
              <select name="kind" required className="rounded-xl border border-[#d7e3ea] px-3 py-2">
                <option value="indefinite">Indefinido</option>
                <option value="fixed">Plazo fijo</option>
              </select>
              <input name="position" required placeholder="Cargo" defaultValue={employee.position || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <textarea name="duties" placeholder="Funciones" defaultValue={employee.position_detail || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 md:col-span-2" />
              <input name="schedule" placeholder="Jornada laboral" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="salary" type="number" placeholder="Remuneración pactada" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="start_date" type="date" required className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="end_date" type="date" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="workplace" placeholder="Lugar de trabajo" defaultValue={employee.pontoon_name || employee.farm_name || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="document" type="file" accept="application/pdf" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <button className="rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white md:col-span-2" disabled={saving}>Crear contrato</button>
            </form>
          )}
          {data.contracts.length === 0 ? <p className="text-sm text-[#5b717a]">Este trabajador no tiene contratos registrados.</p> : data.contracts.map((contract) => (
            <article key={contract.id} className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-aqua">{contract.code} · versión {contract.version}</p>
                  <h3 className="text-xl font-bold text-navy">{contract.position}</h3>
                  <p className="text-sm text-[#5b717a]">{contract.kind === "fixed" ? "Plazo fijo" : "Indefinido"} · {contract.status_label || STATUS_LABEL[contract.status]} · {contract.start_date} a {contract.end_date || "indefinido"}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="rounded-full border border-[#d7e3ea] px-3 py-2 text-sm font-bold text-navy" onClick={() => openAuthorized(`/api/contracts/${contract.id}/pdf/?inline=1&t=${Date.now()}`).catch((err) => setError(err.message))}>Ver PDF</button>
                  <button className="rounded-full border border-[#d7e3ea] px-3 py-2 text-sm font-bold text-navy" onClick={() => openAuthorized(`/api/contracts/${contract.id}/signed-file/`).catch((err) => setError(err.message))}>Descargar</button>
                  {can("contracts", "delete") && (
                    <button className="rounded-full border border-red-200 px-3 py-2 text-sm font-bold text-red-700" onClick={() => setPendingDelete(contract)}>Eliminar</button>
                  )}
                </div>
              </div>
              <p className="text-sm">Jornada: {contract.schedule || "No informada"} · Remuneración pactada: {money(contract.salary)}</p>
              {contract.previous_contract_code && <p className="text-sm text-[#5b717a]">Renueva {contract.previous_contract_code}</p>}
              {can("contracts", "edit") && (
                <label className="text-sm">Cargar PDF existente
                  <input type="file" accept="application/pdf" className="mt-1 block" onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) uploadContract(contract.id, file).catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar el PDF."));
                  }} />
                </label>
              )}
              {can("contracts", "create") && contract.status !== "ended" && (
                <form className="grid gap-2 md:grid-cols-4" onSubmit={(event) => renewContract(event, contract.id)}>
                  <select name="kind" defaultValue={contract.kind} className="rounded-xl border border-[#d7e3ea] px-3 py-2">
                    <option value="indefinite">Indefinido</option>
                    <option value="fixed">Plazo fijo</option>
                  </select>
                  <input name="start_date" type="date" required className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
                  <input name="end_date" type="date" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
                  <button className="rounded-full bg-sea px-4 py-2 text-sm font-bold text-white" disabled={saving}>Renovar</button>
                </form>
              )}
            </article>
          ))}
        </div>
      )}

      {tab === "anexos" && (
        <div className="grid gap-5">
          {can("contracts", "create") && data.contracts.length > 0 && (
            <form className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-5 md:grid-cols-2" onSubmit={createAnnex}>
              <select name="contract" required className="rounded-xl border border-[#d7e3ea] px-3 py-2">
                {data.contracts.map((contract) => <option key={contract.id} value={contract.id}>{contract.code}</option>)}
              </select>
              <input name="title" required placeholder="Título del anexo" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="start_date" type="date" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="document" type="file" accept="application/pdf" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <textarea name="detail" placeholder="Detalle" className="rounded-xl border border-[#d7e3ea] px-3 py-2 md:col-span-2" />
              <button className="rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white md:col-span-2" disabled={saving}>Crear anexo</button>
            </form>
          )}
          {data.annexes.length === 0 ? <p className="text-sm text-[#5b717a]">No hay anexos registrados.</p> : data.annexes.map((annex) => (
            <article key={annex.id} className="rounded-3xl border border-[#d7e3ea] bg-white p-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-aqua">{annex.code}</p>
              <h3 className="text-lg font-bold text-navy">{annex.title}</h3>
              <p className="text-sm text-[#5b717a]">{annex.contract_code} · {annex.start_date || "Sin fecha"} · {annex.sign_status}</p>
              {annex.detail && <p className="mt-2 text-sm">{annex.detail}</p>}
            </article>
          ))}
        </div>
      )}

      {tab === "firmas" && (
        <div className="grid gap-5">
          <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5">
            <h2 className="text-lg font-bold text-navy">Firma electrónica</h2>
            <p className="mt-2 text-sm text-[#5b717a]">{data.signature_provider.legal_note}</p>
            <p className="mt-2 text-sm text-[#5b717a]">
              Prestador configurado: {data.signature_provider.configured ? data.signature_provider.provider_name : "ninguno"}.
              Prestadores acreditados evaluados: {data.signature_provider.available.map((item) => item.name).join(" y ")}.
            </p>
          </section>
          {data.contracts.map((contract) => (
            <article key={contract.id} className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-5">
              <h3 className="text-lg font-bold text-navy">{contract.code}</h3>
              <p className="text-sm text-[#5b717a]">Trabajador: {contract.worker_signed_at ? `${contract.worker_signed_name} · ${contract.worker_signed_at}` : "Pendiente"} · Empresa: {contract.company_signed_at ? `${contract.company_signed_name} · ${contract.company_signed_at}` : "Pendiente"}</p>
              <div className="flex flex-wrap gap-2">
                {(can("contracts", "edit") || can("contracts", "approve")) && (
                  <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" onClick={() => sendForSignature(contract.id)}>Enviar a firma</button>
                )}
                {can("contracts", "edit") && !contract.worker_signed_at && <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy" onClick={() => setSignTarget({ contract, party: "worker" })}>Constancia trabajador</button>}
                {(can("contracts", "approve") || can("contracts", "edit")) && !contract.company_signed_at && <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy" onClick={() => setSignTarget({ contract, party: "company" })}>Constancia empresa</button>}
                {can("contracts", "edit") && (
                  <label className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy">
                    Cargar firmado
                    <input type="file" accept="application/pdf" className="hidden" onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) uploadContract(contract.id, file, "signed_document").catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar el documento firmado."));
                    }} />
                  </label>
                )}
              </div>
            </article>
          ))}
          <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5">
            <h2 className="text-lg font-bold text-navy">Trazabilidad de firmas</h2>
            {data.signatures.length === 0 ? <p className="mt-2 text-sm text-[#5b717a]">No hay solicitudes de firma.</p> : data.signatures.map((item) => (
              <p key={item.id} className="mt-2 text-sm">{item.code} · {item.contract_code} · {item.party_label} · {item.signer_name} · {item.method_label} · {item.status_label} · {item.signed_at || item.requested_at}</p>
            ))}
          </section>
          {can("hr", "create") && (
            <form className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-5 md:grid-cols-2" onSubmit={uploadDocument}>
              <input name="title" required placeholder="Título del documento" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="category" placeholder="Categoría" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="file" type="file" required className="rounded-xl border border-[#d7e3ea] px-3 py-2 md:col-span-2" />
              <button className="rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white md:col-span-2" disabled={saving}>Asociar documento</button>
            </form>
          )}
          {data.documents.map((item) => (
            <p key={item.id} className="rounded-2xl bg-white px-4 py-3 text-sm">{item.code} · {item.title} · {item.category || "Sin categoría"}</p>
          ))}
        </div>
      )}

      {tab === "historial" && (
        <div className="grid gap-5">
          {can("hr", "create") && (
            <form className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-5 md:grid-cols-2" onSubmit={addHistory}>
              <input name="event" required placeholder="Evento" className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <input name="happened_at" type="date" required className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
              <textarea name="detail" placeholder="Detalle" className="rounded-xl border border-[#d7e3ea] px-3 py-2 md:col-span-2" />
              <button className="rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white md:col-span-2" disabled={saving}>Registrar modificación</button>
            </form>
          )}
          {data.history.length === 0 ? <p className="text-sm text-[#5b717a]">No hay historial registrado.</p> : data.history.map((item) => (
            <article key={item.id} className="rounded-3xl border border-[#d7e3ea] bg-white p-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-aqua">{item.code}</p>
              <h3 className="font-bold text-navy">{item.event}</h3>
              <p className="text-sm text-[#5b717a]">{item.happened_at}</p>
              {item.detail && <p className="mt-2 text-sm">{item.detail}</p>}
            </article>
          ))}
          {currentContract && <p className="text-sm text-[#5b717a]">Contrato de referencia actual: {currentContract.code}</p>}
        </div>
      )}

      {pendingDelete && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">Confirmar baja</h2>
            <p className="mt-3 text-sm text-[#5b717a]">
              Vas a dar de baja el contrato {pendingDelete.code}. Dejará de aparecer en la ficha, se conservará el historial y la ID no se reutilizará.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="rounded-full px-4 py-2 text-sm font-bold text-sea" onClick={() => setPendingDelete(null)}>Cancelar</button>
              <button className="rounded-full bg-red-700 px-4 py-2 text-sm font-bold text-white" disabled={saving} onClick={confirmDeleteContract}>
                {saving ? "Procesando…" : "Confirmar baja"}
              </button>
            </div>
          </div>
        </div>
      )}

      {signTarget && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">Constancia interna</h2>
            <p className="mt-2 text-sm text-[#5b717a]">Esta imagen queda como constancia interna. No equivale automáticamente a una firma electrónica avanzada con validez legal en Chile.</p>
            <div className="mt-4"><SignaturePad onChange={setSignature} /></div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="rounded-full px-4 py-2 text-sm font-bold text-sea" onClick={() => setSignTarget(null)}>Cancelar</button>
              <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" disabled={saving} onClick={submitInternalSign}>{saving ? "Guardando…" : "Guardar constancia"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
