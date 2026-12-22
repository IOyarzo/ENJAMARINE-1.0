import { CheckCircle2, Eye, Paperclip, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { api, apiList } from "../api";
import { useAuth } from "../auth";
import { sanitizeRutInput } from "../rut";

type Worker = { id: number; code: string; full_name: string; rut: string | null; position: string };
type Pontoon = { id: number; code: string; name: string; farm_name?: string };
type Attachment = { id: number; code: string; file: string; uploaded_at: string; title?: string };
type Member = {
  id: number;
  code: string;
  employee: number;
  employee_name: string;
  employee_rut: string | null;
  employee_position: string;
  status: string;
  observations: string;
  check_in: string | null;
  check_out: string | null;
  completed_at: string | null;
  lodging: string;
};
type ServiceStaff = {
  id: number;
  code: string;
  employee: number | null;
  employee_name: string;
  employee_rut: string | null;
  employee_position: string;
  personal_name: string;
  check_in: string | null;
  check_out: string | null;
  lodging: string;
  status: string;
  notes: string;
  completed_at: string | null;
};
type ServiceLog = {
  id: number;
  code: string;
  date_label: string;
  center_client_job: string;
  farm: number | null;
  farm_name: string;
  pontoon: number | null;
  pontoon_name: string;
  work_order_code: string;
  job_detail: string;
  staff_summary: string;
  notes: string;
  staff: ServiceStaff[];
  transports: { id: number; code: string; mobilization: string; employee_name?: string; price?: string | null; outbound?: number | null; inbound?: number | null; total?: string | null }[];
  others: { id: number; code: string; detail: string; price: string | null; product_name?: string }[];
  attachments: Attachment[];
};
type Logbook = {
  id: number;
  code: string;
  worker: number | null;
  worker_name: string;
  worker_rut: string;
  pontoon: number;
  pontoon_name: string;
  farm_name: string;
  title: string;
  work_done: string;
  observations: string;
  incidents: string;
  assigned_at: string | null;
  scheduled_at: string | null;
  completed_at: string | null;
  status: string;
  recorded_at: string;
  author: number | null;
  supervisor: number | null;
  supervisor_name: string;
  participants: number[];
  members: Member[];
  attachments: Attachment[];
};
type Participant = {
  key: string;
  employee: number | null;
  name: string;
  rut: string;
  position: string;
  status: string;
  observations: string;
  check_in: string | null;
  check_out: string | null;
  completed_at: string | null;
  lodging: string;
  staffId?: number;
};
type InboxRow = {
  key: string;
  kind: "bitacora" | "servicio";
  id: number;
  code: string;
  participants: Participant[];
  worker_name: string;
  worker_rut: string;
  pontoon: number | null;
  pontoon_name: string;
  farm_name: string;
  title: string;
  work_done: string;
  observations: string;
  assigned_at: string | null;
  scheduled_at: string | null;
  completed_at: string | null;
  status: string;
  supervisor_name: string;
  logbook?: Logbook;
  service?: ServiceLog;
};

const STATUS_OPTIONS = [
  { value: "pending", label: "Pendiente" },
  { value: "in_progress", label: "En ejecución" },
  { value: "done", label: "Finalizado" },
  { value: "review", label: "En revisión" },
  { value: "observed", label: "Observado" },
];

function statusLabel(value: string) {
  return STATUS_OPTIONS.find((item) => item.value === value)?.label || value || "—";
}

function text(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function serviceStatus(staff: ServiceStaff[]) {
  if (!staff.length) return "pending";
  if (staff.every((item) => item.status === "done" || item.check_out)) return "done";
  if (staff.some((item) => item.status === "review")) return "review";
  if (staff.some((item) => item.status === "in_progress" || item.check_in)) return "in_progress";
  return "pending";
}

function hasValue(value: unknown) {
  return !(value === null || value === undefined || value === "");
}

function DetailField({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="rounded-2xl bg-foam px-3 py-2">
      <dt className="text-xs font-bold uppercase tracking-wide text-sea">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{text(value)}</dd>
    </div>
  );
}

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h3 className="text-sm font-bold text-navy">{title}</h3>
      {children}
    </section>
  );
}

function bookParticipants(book: Logbook): Participant[] {
  if (book.members?.length) {
    return book.members.map((member) => ({
      key: member.code || `m-${member.id}`,
      employee: member.employee,
      name: member.employee_name,
      rut: member.employee_rut || "",
      position: member.employee_position || "",
      status: member.status,
      observations: member.observations,
      check_in: member.check_in,
      check_out: member.check_out,
      completed_at: member.completed_at,
      lodging: member.lodging,
    }));
  }
  return [];
}

function serviceParticipants(service: ServiceLog): Participant[] {
  return (service.staff || []).map((staff) => ({
    key: staff.code,
    employee: staff.employee,
    name: staff.employee_name || staff.personal_name,
    rut: staff.employee_rut || "",
    position: staff.employee_position || "",
    status: staff.status || (staff.check_out ? "done" : staff.check_in ? "in_progress" : "pending"),
    observations: staff.notes || "",
    check_in: staff.check_in,
    check_out: staff.check_out,
    completed_at: staff.completed_at || staff.check_out,
    lodging: staff.lodging,
    staffId: staff.id,
  }));
}

export function LogbookPage({ embedded = false }: { embedded?: boolean }) {
  const { user, can } = useAuth();
  const [books, setBooks] = useState<Logbook[]>([]);
  const [services, setServices] = useState<ServiceLog[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [pontoons, setPontoons] = useState<Pontoon[]>([]);
  const [query, setQuery] = useState("");
  const [workerFilter, setWorkerFilter] = useState("");
  const [rutFilter, setRutFilter] = useState("");
  const [pontoonFilter, setPontoonFilter] = useState("");
  const [workFilter, setWorkFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [current, setCurrent] = useState<InboxRow | null>(null);
  const [detail, setDetail] = useState<InboxRow | null>(null);
  const [pendingDelete, setPendingDelete] = useState<InboxRow | null>(null);
  const [completeRow, setCompleteRow] = useState<InboxRow | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const [nextBooks, nextServices, people, sites] = await Promise.all([
      apiList<Logbook>("/api/logbooks/"),
      apiList<ServiceLog>("/api/service-logs/"),
      api<Worker[]>("/api/logbooks/workers/"),
      apiList<Pontoon>("/api/pontoons/").catch(() => [] as Pontoon[]),
    ]);
    setBooks(nextBooks);
    setServices(nextServices);
    setWorkers(people);
    setPontoons(sites);
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar la bitácora."));
  }, []);

  useEffect(() => {
    if (success) toast.success(success);
  }, [success]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const rows = useMemo<InboxRow[]>(() => {
    const bookRows = books.map((book) => {
      const participants = bookParticipants(book);
      return {
        key: `bit-${book.id}`,
        kind: "bitacora" as const,
        id: book.id,
        code: book.code,
        participants,
        worker_name: participants.map((item) => item.name).filter(Boolean).join(", ") || book.worker_name,
        worker_rut: participants.map((item) => item.rut).filter(Boolean).join(", ") || book.worker_rut,
        pontoon: book.pontoon,
        pontoon_name: book.pontoon_name,
        farm_name: book.farm_name,
        title: book.title,
        work_done: book.work_done,
        observations: book.observations,
        assigned_at: book.assigned_at,
        scheduled_at: book.scheduled_at,
        completed_at: book.completed_at,
        status: book.status,
        supervisor_name: book.supervisor_name,
        logbook: book,
      };
    });
    const serviceRows = services.map((service) => {
      const participants = serviceParticipants(service);
      const checkIns = participants.map((item) => item.check_in).filter(Boolean).sort();
      const checkOuts = participants.map((item) => item.completed_at || item.check_out).filter(Boolean).sort();
      return {
        key: `ser-${service.id}`,
        kind: "servicio" as const,
        id: service.id,
        code: service.code,
        participants,
        worker_name: participants.map((item) => item.name).filter(Boolean).join(", ") || service.staff_summary,
        worker_rut: participants.map((item) => item.rut).filter(Boolean).join(", "),
        pontoon: service.pontoon,
        pontoon_name: service.pontoon_name,
        farm_name: service.farm_name,
        title: service.center_client_job,
        work_done: service.job_detail,
        observations: service.notes,
        assigned_at: checkIns[0] || null,
        scheduled_at: checkIns[0] || null,
        completed_at: participants.length && participants.every((item) => item.completed_at || item.check_out) ? checkOuts[checkOuts.length - 1] || null : null,
        status: serviceStatus(service.staff || []),
        supervisor_name: "",
        service,
      };
    });
    return [...bookRows, ...serviceRows];
  }, [books, services]);

  const filtered = useMemo(() => {
    const textQuery = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (textQuery) {
        const haystack = [row.code, row.worker_name, row.worker_rut, row.title, row.work_done, row.pontoon_name, row.farm_name, row.observations, row.supervisor_name].join(" ").toLowerCase();
        if (!haystack.includes(textQuery)) return false;
      }
      if (workerFilter && !row.participants.some((item) => String(item.employee || "") === workerFilter)) return false;
      if (rutFilter && !row.participants.some((item) => (item.rut || "").toLowerCase().includes(rutFilter.trim().toLowerCase())) && !(row.worker_rut || "").toLowerCase().includes(rutFilter.trim().toLowerCase())) return false;
      if (pontoonFilter && String(row.pontoon || "") !== pontoonFilter) return false;
      if (workFilter && ![row.title, row.work_done].join(" ").toLowerCase().includes(workFilter.trim().toLowerCase())) return false;
      if (statusFilter && row.status !== statusFilter && !row.participants.some((item) => item.status === statusFilter)) return false;
      const scheduled = String(row.scheduled_at || row.assigned_at || "").slice(0, 10);
      if (fromDate && scheduled && scheduled < fromDate) return false;
      if (toDate && scheduled && scheduled > toDate) return false;
      if ((fromDate || toDate) && !scheduled) return false;
      return true;
    });
  }, [rows, query, workerFilter, rutFilter, pontoonFilter, workFilter, statusFilter, fromDate, toDate]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const selectedWorkers = data.getAll("workers").map((value) => Number(value)).filter(Boolean);
    if (current?.kind !== "servicio" && !selectedWorkers.length) {
      setError("Selecciona al menos un trabajador registrado.");
      return;
    }
    setSaving(true);
    try {
      if (current?.kind === "servicio" && current.service) {
        await api(`/api/service-logs/${current.service.id}/`, {
          method: "PATCH",
          body: JSON.stringify({
            center_client_job: String(data.get("title") || "").trim(),
            job_detail: String(data.get("work_done") || "").trim(),
            notes: String(data.get("observations") || "").trim(),
            pontoon: data.get("pontoon") ? Number(data.get("pontoon")) : null,
          }),
        });
        setSuccess("Registro de servicio actualizado. Los trabajadores siguen en el mismo registro.");
      } else {
        const body = {
          workers: selectedWorkers,
          pontoon: Number(data.get("pontoon")),
          title: String(data.get("title") || "").trim(),
          work_done: String(data.get("work_done") || "").trim(),
          assigned_at: String(data.get("assigned_at") || "") || null,
          scheduled_at: String(data.get("scheduled_at") || "") || null,
          completed_at: String(data.get("completed_at") || "") || null,
          status: String(data.get("status") || "pending"),
          recorded_at: String(data.get("recorded_at") || "") || null,
          observations: String(data.get("observations") || "").trim(),
          incidents: String(data.get("incidents") || "").trim(),
          supervisor: data.get("supervisor") ? Number(data.get("supervisor")) : null,
          author: data.get("author") ? Number(data.get("author")) : null,
        };
        if (formMode === "edit" && current?.logbook) {
          await api(`/api/logbooks/${current.logbook.id}/`, { method: "PATCH", body: JSON.stringify(body) });
          setSuccess("Registro actualizado correctamente.");
        } else {
          await api("/api/logbooks/", { method: "POST", body: JSON.stringify(body) });
          setSuccess("Bitácora creada con los trabajadores seleccionados.");
        }
      }
      setFormMode(null);
      setCurrent(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el registro.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setSaving(true);
    try {
      const path = pendingDelete.kind === "servicio" && pendingDelete.service
        ? `/api/service-logs/${pendingDelete.service.id}/`
        : `/api/logbooks/${pendingDelete.id}/`;
      await api(path, { method: "DELETE" });
      setSuccess("Registro dado de baja. El historial se conserva y la ID no se reutilizará.");
      setPendingDelete(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el registro.");
    } finally {
      setSaving(false);
    }
  }

  async function submitComplete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!completeRow) return;
    const data = new FormData(event.currentTarget);
    const employee = Number(data.get("employee") || user?.employee || 0);
    setSaving(true);
    try {
      if (completeRow.kind === "servicio") {
        const staff = completeRow.participants.find((item) => item.employee === employee);
        if (!staff?.staffId) throw new Error("Selecciona el trabajador que registra el cumplimiento.");
        await api(`/api/service-staff/${staff.staffId}/complete/`, {
          method: "POST",
          body: JSON.stringify({
            completed_at: data.get("completed_at"),
            observations: data.get("observations"),
          }),
        });
      } else {
        await api(`/api/logbooks/${completeRow.id}/complete/`, {
          method: "POST",
          body: JSON.stringify({
            employee,
            completed_at: data.get("completed_at"),
            observations: data.get("observations"),
          }),
        });
      }
      setSuccess("Cumplimiento individual registrado.");
      setCompleteRow(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el cumplimiento.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadEvidence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size) return;
    setSaving(true);
    try {
      if (detail.kind === "servicio" && detail.service) {
        data.set("service", String(detail.service.id));
        await api("/api/service-attachments/", { method: "POST", body: data });
      } else {
        data.set("logbook", String(detail.id));
        await api("/api/logbook-attachments/", { method: "POST", body: data });
      }
      setSuccess("Evidencia adjuntada.");
      setDetail(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo adjuntar el archivo.");
    } finally {
      setSaving(false);
    }
  }

  async function saveMember(event: FormEvent<HTMLFormElement>, participant: Participant) {
    event.preventDefault();
    if (!detail) return;
    const data = new FormData(event.currentTarget);
    setSaving(true);
    try {
      if (detail.kind === "servicio" && participant.staffId) {
        await api(`/api/service-staff/${participant.staffId}/participation/`, {
          method: "POST",
          body: JSON.stringify({
            status: data.get("status"),
            notes: String(data.get("observations") || "").trim(),
            check_in: String(data.get("check_in") || "") || null,
            check_out: String(data.get("check_out") || "") || null,
            completed_at: String(data.get("completed_at") || "") || null,
            lodging: String(data.get("lodging") || "").trim(),
          }),
        });
      } else {
        await api(`/api/logbooks/${detail.id}/member/`, {
          method: "POST",
          body: JSON.stringify({
            employee: participant.employee,
            status: data.get("status"),
            observations: String(data.get("observations") || "").trim(),
            check_in: String(data.get("check_in") || "") || null,
            check_out: String(data.get("check_out") || "") || null,
            completed_at: String(data.get("completed_at") || "") || null,
            lodging: String(data.get("lodging") || "").trim(),
          }),
        });
      }
      setSuccess(`Participación de ${participant.name} actualizada.`);
      setDetail(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar la participación.");
    } finally {
      setSaving(false);
    }
  }

  function canComplete(row: InboxRow) {
    if (row.status === "done") return false;
    if (can("logbooks", "edit")) return row.participants.some((item) => item.status !== "done" && item.status !== "review");
    if (!user?.employee) return false;
    const mine = row.participants.find((item) => item.employee === user.employee);
    return Boolean(mine && mine.status !== "done" && mine.status !== "review");
  }

  function canEditParticipant(participant: Participant) {
    if (can("logbooks", "edit")) return true;
    return Boolean(user?.employee && participant.employee === user.employee);
  }

  const selectedWorkerIds = current?.participants.map((item) => item.employee).filter(Boolean) as number[] | undefined;
  const pontoonOptions = pontoons.length
    ? pontoons
    : Array.from(new Map(rows.filter((row) => row.pontoon).map((row) => [row.pontoon, { id: row.pontoon as number, code: "", name: row.pontoon_name }])).values());

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        {embedded ? (
          <p className="text-sm font-semibold text-sea">Bandeja compartida de trabajos</p>
        ) : (
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Operaciones</p>
            <h1 className="mt-1 text-3xl font-bold text-navy">Bitácoras</h1>
            <p className="mt-2 text-sm text-[#5b717a]">Una sola bandeja: cada trabajo conserva su ID y reúne a todos los trabajadores del equipo.</p>
          </div>
        )}
        {can("logbooks", "create") && (
          <button className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-sea sm:w-auto" onClick={() => { setCurrent(null); setFormMode("create"); }}>
            <Plus size={16} /> Nuevo trabajo
          </button>
        )}
      </div>

      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-4 md:grid-cols-2 xl:grid-cols-4">
        <label className="relative md:col-span-2">
          <Search size={16} className="absolute left-3 top-3.5 text-[#5b717a]" />
          <input className="w-full rounded-xl border border-[#d7e3ea] py-3 pl-9 pr-4 outline-none focus:border-aqua" placeholder="Buscar por ID, trabajador, RUT o trabajo" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm" value={workerFilter} onChange={(event) => setWorkerFilter(event.target.value)}>
          <option value="">Trabajador</option>
          {workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.code} · {worker.full_name}</option>)}
        </select>
        <input className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm" placeholder="RUT" value={rutFilter} onChange={(event) => setRutFilter(sanitizeRutInput(event.target.value))} />
        <select className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm" value={pontoonFilter} onChange={(event) => setPontoonFilter(event.target.value)}>
          <option value="">Centro o pontón</option>
          {pontoonOptions.map((pontoon) => <option key={pontoon.id} value={pontoon.id}>{pontoon.code ? `${pontoon.code} · ` : ""}{pontoon.name}</option>)}
        </select>
        <input className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm" placeholder="Actividad" value={workFilter} onChange={(event) => setWorkFilter(event.target.value)} />
        <select className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="">Estado</option>
          {STATUS_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">
          Desde
          <input type="date" className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm font-medium normal-case tracking-normal text-ink" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
        </label>
        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">
          Hasta
          <input type="date" className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm font-medium normal-case tracking-normal text-ink" value={toDate} onChange={(event) => setToDate(event.target.value)} />
        </label>
      </div>

      <div className="grid gap-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-3xl border border-[#d7e3ea] bg-white p-5 text-sm text-[#5b717a]">
            <p className="font-semibold text-navy">Sin registros para mostrar</p>
            <p className="mt-1">No hay trabajos en la bandeja.</p>
          </div>
        ) : filtered.map((row) => (
          <article key={row.key} className="rounded-3xl border border-[#d7e3ea] bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-navy">{row.code}</p>
                <p className="mt-1 text-sm text-ink">{text(row.title || row.work_done)}</p>
                <p className="mt-1 text-xs text-[#5b717a]">{text(row.worker_name)} · {text(row.pontoon_name || row.farm_name)}</p>
              </div>
              <span className="rounded-full bg-foam px-3 py-1 text-xs font-bold text-sea">{statusLabel(row.status)}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="rounded-full border border-[#d7e3ea] px-3 py-2 text-sm font-bold text-navy" onClick={() => setDetail(row)}>Ver trabajo</button>
              {canComplete(row) && <button className="rounded-full bg-navy px-3 py-2 text-sm font-bold text-white" onClick={() => setCompleteRow(row)}>Registrar cumplimiento</button>}
            </div>
          </article>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-3xl border border-[#d7e3ea] bg-white md:block">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-foam text-sea">
            <tr>
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">Trabajadores</th>
              <th className="px-4 py-3">Trabajo</th>
              <th className="px-4 py-3">Centro o pontón</th>
              <th className="px-4 py-3">Ingreso</th>
              <th className="px-4 py-3">Realización</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td className="px-4 py-8 text-center text-[#5b717a]" colSpan={8}><p className="font-semibold text-navy">Sin registros para mostrar</p><p className="mt-1 text-sm">No hay trabajos en la bandeja.</p></td></tr>
            ) : filtered.map((row) => (
              <tr key={row.key} className="border-t border-[#eef3f6] hover:bg-foam">
                <td className="whitespace-nowrap px-4 py-3 font-semibold text-navy">{row.code}</td>
                <td className="px-4 py-3">{text(row.worker_name)}</td>
                <td className="px-4 py-3">{text(row.title || row.work_done)}</td>
                <td className="px-4 py-3">{text(row.pontoon_name || row.farm_name)}</td>
                <td className="px-4 py-3">{text(row.assigned_at)}</td>
                <td className="px-4 py-3">{text(row.scheduled_at)}</td>
                <td className="px-4 py-3">{statusLabel(row.status)}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <div className="inline-flex items-center gap-0.5 rounded-full border border-[#d7e3ea] bg-white p-0.5">
                    <button className="rounded-full p-2 text-sea hover:bg-foam" title="Ver detalle" onClick={() => setDetail(row)}><Eye size={16} /></button>
                    {canComplete(row) && (
                      <button className="rounded-full p-2 text-sea hover:bg-foam" title="Registrar cumplimiento" onClick={() => setCompleteRow(row)}><CheckCircle2 size={16} /></button>
                    )}
                    {can("logbooks", "edit") && <button className="rounded-full p-2 text-sea hover:bg-foam" title="Editar" onClick={() => { setCurrent(row); setFormMode("edit"); }}><Pencil size={16} /></button>}
                    {can("logbooks", "delete") && <button className="rounded-full p-2 text-red-700 hover:bg-red-50" title="Eliminar" onClick={() => setPendingDelete(row)}><Trash2 size={16} /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {formMode && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <form onSubmit={onSubmit} className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">{formMode === "edit" ? "Editar trabajo" : "Nuevo trabajo"}</h2>
            <p className="mt-1 text-sm text-[#5b717a]">{formMode === "edit" && current ? `ID ${current.code}` : "La ID se asignará automáticamente al guardar."}</p>
            <div className="mt-4 grid gap-3">
              <p className="text-sm text-[#5b717a]">Orden sugerido: pontón, trabajadores, descripción, fechas y confirmación. Un mismo trabajo queda en un solo registro aunque participen varios operarios.</p>
              <label className="grid gap-1 text-sm font-semibold text-sea">1. Centro o pontón *
                <select name="pontoon" required={current?.kind !== "servicio"} defaultValue={current?.pontoon || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
                  <option value="">Seleccionar</option>
                  {pontoonOptions.map((pontoon) => <option key={pontoon.id} value={pontoon.id}>{pontoon.code ? `${pontoon.code} · ` : ""}{pontoon.name}</option>)}
                </select>
              </label>
              <fieldset className="grid gap-2 rounded-2xl border border-[#d7e3ea] p-3">
                <legend className="px-1 text-sm font-semibold text-sea">2. Trabajadores asignados *</legend>
                {current?.kind === "servicio" ? (
                  <p className="text-sm text-ink">{text(current.worker_name)}</p>
                ) : workers.map((worker) => (
                  <label key={worker.id} className="flex items-center gap-2 text-sm font-medium text-ink">
                    <input type="checkbox" name="workers" value={worker.id} defaultChecked={selectedWorkerIds?.includes(worker.id)} />
                    {worker.code} · {worker.full_name} · {worker.rut || "Sin RUT"}
                  </label>
                ))}
              </fieldset>
              <label className="grid gap-1 text-sm font-semibold text-sea">3. Nombre o título del trabajo *
                <input name="title" required defaultValue={current?.title || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-sea">Descripción de las actividades
                <textarea name="work_done" defaultValue={current?.work_done || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" rows={3} />
              </label>
              {current?.kind !== "servicio" && (
                <>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Fecha de ingreso
                    <input name="assigned_at" type="date" defaultValue={current?.assigned_at || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Fecha de realización del trabajo
                    <input name="scheduled_at" type="date" defaultValue={current?.scheduled_at || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Fecha de cumplimiento
                    <input name="completed_at" type="date" defaultValue={current?.completed_at || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Estado
                    <select name="status" defaultValue={current?.status || "pending"} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
                      {STATUS_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Responsable o supervisor
                    <select name="supervisor" defaultValue={current?.logbook?.supervisor || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
                      <option value="">Seleccionar</option>
                      {workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.code} · {worker.full_name}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Fecha y hora de registro
                    <input name="recorded_at" type="datetime-local" defaultValue={current?.logbook?.recorded_at ? String(current.logbook.recorded_at).slice(0, 16) : ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Autor
                    <select name="author" defaultValue={current?.logbook?.author || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
                      <option value="">Seleccionar</option>
                      {workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.code} · {worker.full_name}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-sea">Incidentes
                    <textarea name="incidents" defaultValue={current?.logbook?.incidents || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" rows={2} />
                  </label>
                </>
              )}
              <label className="grid gap-1 text-sm font-semibold text-sea">Observaciones generales
                <textarea name="observations" defaultValue={current?.observations || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" rows={2} />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="rounded-full px-4 py-2 text-sm font-bold text-sea" onClick={() => setFormMode(null)}>Cancelar</button>
              <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eef3f6] px-6 py-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Detalle de bitácora</p>
                <h2 className="mt-1 text-xl font-bold text-navy">{detail.code}</h2>
                <p className="mt-1 text-sm text-[#5b717a]">{text(detail.worker_name)} · {text(detail.title)}</p>
              </div>
              <span className="rounded-full bg-foam px-3 py-1 text-xs font-bold text-sea">{statusLabel(detail.status)}</span>
            </div>

            <div className="grid gap-5 overflow-auto px-6 py-5">
              <DetailSection title="Trabajo compartido">
                <dl className="grid gap-3 md:grid-cols-2">
                  <DetailField label="Centro" value={detail.farm_name} />
                  <DetailField label="Pontón" value={detail.pontoon_name} />
                  <DetailField label="Título" value={detail.title} />
                  <DetailField label="Responsable o supervisor" value={detail.supervisor_name} />
                  <DetailField label="Fecha de ingreso" value={detail.assigned_at} />
                  <DetailField label="Fecha de realización" value={detail.scheduled_at} />
                  <DetailField label="Fecha de cumplimiento" value={detail.completed_at} />
                  <DetailField label="Estado" value={statusLabel(detail.status)} />
                  {detail.service && <DetailField label="Fecha del servicio" value={detail.service.date_label} />}
                  {detail.service && <DetailField label="Orden de trabajo" value={detail.service.work_order_code} />}
                  {hasValue(detail.work_done) && <DetailField label="Descripción" value={detail.work_done} />}
                  {hasValue(detail.observations) && <DetailField label="Observaciones generales" value={detail.observations} />}
                  {hasValue(detail.logbook?.incidents) && <DetailField label="Incidentes" value={detail.logbook?.incidents} />}
                </dl>
              </DetailSection>

              <DetailSection title="Trabajadores participantes">
                <div className="grid gap-3">
                  {detail.participants.map((participant) => (
                    <form key={participant.key} onSubmit={(event) => saveMember(event, participant)} className="grid gap-3 rounded-2xl border border-[#d7e3ea] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-navy">{participant.name}</p>
                          <p className="text-xs text-[#5b717a]">{participant.key} · {text(participant.rut)} · {text(participant.position)}</p>
                        </div>
                        <span className="rounded-full bg-foam px-3 py-1 text-xs font-bold text-sea">{statusLabel(participant.status)}</span>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">Estado de participación
                          <select name="status" defaultValue={participant.status || "pending"} disabled={!canEditParticipant(participant)} className="rounded-xl border border-[#d7e3ea] px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink">
                            {STATUS_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                          </select>
                        </label>
                        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">Fecha de ingreso
                          <input name="check_in" type="date" defaultValue={participant.check_in || ""} disabled={!canEditParticipant(participant)} className="rounded-xl border border-[#d7e3ea] px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink" />
                        </label>
                        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">Fecha de salida
                          <input name="check_out" type="date" defaultValue={participant.check_out || ""} disabled={!canEditParticipant(participant)} className="rounded-xl border border-[#d7e3ea] px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink" />
                        </label>
                        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">Fecha de cumplimiento
                          <input name="completed_at" type="date" defaultValue={participant.completed_at || ""} disabled={!canEditParticipant(participant)} className="rounded-xl border border-[#d7e3ea] px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink" />
                        </label>
                        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea md:col-span-2">Pensión
                          <input name="lodging" defaultValue={participant.lodging || ""} disabled={!canEditParticipant(participant)} className="rounded-xl border border-[#d7e3ea] px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink" />
                        </label>
                        <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea md:col-span-2">Observaciones individuales
                          <textarea name="observations" defaultValue={participant.observations || ""} disabled={!canEditParticipant(participant)} className="rounded-xl border border-[#d7e3ea] px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink" rows={2} />
                        </label>
                      </div>
                      {canEditParticipant(participant) && (
                        <div className="flex justify-end">
                          <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy" disabled={saving}>Guardar participación</button>
                        </div>
                      )}
                    </form>
                  ))}
                </div>
              </DetailSection>

              {detail.service && (
                <>
                  <DetailSection title="Movilización">
                    <div className="overflow-x-auto rounded-2xl border border-[#d7e3ea]">
                      <table className="min-w-full text-left text-sm">
                        <thead className="bg-foam text-sea">
                          <tr>
                            <th className="px-3 py-2">ID</th>
                            <th className="px-3 py-2">Movilización</th>
                            <th className="px-3 py-2">Precio</th>
                            <th className="px-3 py-2">Ida</th>
                            <th className="px-3 py-2">Vuelta</th>
                            <th className="px-3 py-2">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.service.transports.map((item) => (
                            <tr key={item.id} className="border-t border-[#eef3f6]">
                              <td className="px-3 py-2 font-semibold text-navy">{item.code}</td>
                              <td className="px-3 py-2">{text(item.mobilization)}</td>
                              <td className="px-3 py-2">{text(item.price)}</td>
                              <td className="px-3 py-2">{text(item.outbound)}</td>
                              <td className="px-3 py-2">{text(item.inbound)}</td>
                              <td className="px-3 py-2">{text(item.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </DetailSection>
                  <DetailSection title="Otros">
                    <div className="overflow-x-auto rounded-2xl border border-[#d7e3ea]">
                      <table className="min-w-full text-left text-sm">
                        <thead className="bg-foam text-sea">
                          <tr>
                            <th className="px-3 py-2">ID</th>
                            <th className="px-3 py-2">Detalle</th>
                            <th className="px-3 py-2">Producto</th>
                            <th className="px-3 py-2">Precio</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.service.others.map((item) => (
                            <tr key={item.id} className="border-t border-[#eef3f6]">
                              <td className="px-3 py-2 font-semibold text-navy">{item.code}</td>
                              <td className="px-3 py-2">{text(item.detail)}</td>
                              <td className="px-3 py-2">{text(item.product_name)}</td>
                              <td className="px-3 py-2">{text(item.price)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </DetailSection>
                </>
              )}

              <DetailSection title="Evidencias">
                {((detail.logbook?.attachments || detail.service?.attachments) || []).length === 0 ? (
                  <p className="text-sm text-[#5b717a]">No hay fotografías ni documentos adjuntos.</p>
                ) : (
                  <ul className="grid gap-2">
                    {(detail.logbook?.attachments || detail.service?.attachments || []).map((item) => (
                      <li key={item.id} className="rounded-2xl bg-foam px-3 py-2 text-sm">
                        <a className="font-semibold text-sea" href={item.file} target="_blank" rel="noreferrer">{item.code}{item.title ? ` · ${item.title}` : ""}</a>
                      </li>
                    ))}
                  </ul>
                )}
                {can("logbooks", "create") && (
                  <form onSubmit={uploadEvidence} className="flex flex-wrap items-end gap-3">
                    <input name="file" type="file" className="text-sm" />
                    <button className="inline-flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" disabled={saving}><Paperclip size={16} /> Subir evidencia</button>
                  </form>
                )}
              </DetailSection>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#eef3f6] px-6 py-4">
              {canComplete(detail) && (
                <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy" onClick={() => { setCompleteRow(detail); setDetail(null); }}>Registrar cumplimiento</button>
              )}
              {can("logbooks", "edit") && (
                <button className="rounded-full border border-[#d7e3ea] px-4 py-2 text-sm font-bold text-navy" onClick={() => { setCurrent(detail); setFormMode("edit"); setDetail(null); }}>Editar</button>
              )}
              <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" onClick={() => setDetail(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {completeRow && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <form onSubmit={submitComplete} className="w-full max-w-md rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">Registrar cumplimiento</h2>
            <p className="mt-2 text-sm text-[#5b717a]">{completeRow.code} · {completeRow.title}</p>
            <label className="mt-4 grid gap-1 text-sm font-semibold text-sea">Trabajador
              <select name="employee" required defaultValue={user?.employee || completeRow.participants[0]?.employee || ""} className="rounded-xl border border-[#d7e3ea] px-3 py-2">
                <option value="">Seleccionar</option>
                {completeRow.participants.filter((item) => can("logbooks", "edit") || item.employee === user?.employee).map((item) => (
                  <option key={item.key} value={item.employee || ""}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="mt-3 grid gap-1 text-sm font-semibold text-sea">Fecha de cumplimiento
              <input name="completed_at" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="rounded-xl border border-[#d7e3ea] px-3 py-2" />
            </label>
            <label className="mt-3 grid gap-1 text-sm font-semibold text-sea">Observaciones individuales
              <textarea name="observations" className="rounded-xl border border-[#d7e3ea] px-3 py-2" rows={2} />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="rounded-full px-4 py-2 text-sm font-bold text-sea" onClick={() => setCompleteRow(null)}>Cancelar</button>
              <button className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white" disabled={saving}>{saving ? "Guardando…" : "Registrar"}</button>
            </div>
          </form>
        </div>
      )}

      {pendingDelete && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold text-navy">Confirmar baja</h2>
            <p className="mt-3 text-sm text-[#5b717a]">Vas a dar de baja {pendingDelete.code}. El registro dejará de aparecer, se conservará el historial y la ID no se reutilizará.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="rounded-full px-4 py-2 text-sm font-bold text-sea" onClick={() => setPendingDelete(null)}>Cancelar</button>
              <button className="rounded-full bg-red-700 px-4 py-2 text-sm font-bold text-white" disabled={saving} onClick={confirmDelete}>{saving ? "Procesando…" : "Confirmar baja"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
