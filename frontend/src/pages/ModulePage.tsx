import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api, apiList } from "../api";
import { useAuth } from "../auth";
import { Badge, statusTone } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Modal } from "../components/ui/dialog";
import type { Field, ModuleConfig, ModuleView } from "../modules";
import { isRutField, sanitizeRutInput } from "../rut";

type Row = Record<string, unknown>;

const ADMIN_KEYS = new Set(["hr", "contracts", "payroll"]);
const SYSTEM_KEYS = new Set(["users", "audit", "settings"]);
const PAGE_SIZE = 12;

const IDENTITY = new Set(["rut", "first_name", "last_name", "nationality", "birth_date", "full_name", "name", "code"]);
const CONTACT = new Set(["email", "phone", "address", "city", "personal_email"]);

export function ModulePage({ config, embedded = false }: { config: ModuleConfig; embedded?: boolean }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const views = config.tabs?.length ? config.tabs : [config];
  const [tabId, setTabId] = useState(views[0].id);
  const view = views.find((item) => item.id === tabId) || views[0];
  const [rows, setRows] = useState<Row[]>([]);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortKey, setSortKey] = useState("code");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [current, setCurrent] = useState<Row | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [lookups, setLookups] = useState<Record<string, { value: string; label: string }[]>>({});
  const [page, setPage] = useState(1);

  async function load(target: ModuleView = view) {
    try {
      setRows(await apiList<Row>(target.endpoint));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el módulo.");
    }
  }

  useEffect(() => {
    setQuery("");
    setFilters({});
    setFromDate("");
    setToDate("");
    setSortKey("code");
    setPage(1);
    load(view);
  }, [view.endpoint]);

  useEffect(() => {
    const lookupFields = view.fields.filter((field) => (field.type === "lookup" || field.type === "multilookup") && field.lookup);
    if (!lookupFields.length) {
      setLookups({});
      return;
    }
    Promise.all(
      lookupFields.map(async (field) => {
        const options = (await apiList<Row>(field.lookup!.endpoint)).map((row) => ({
          value: String(row.id ?? ""),
          label: field.lookup!.labelKeys.map((key) => String(row[key] ?? "")).filter(Boolean).join(" · "),
        }));
        return [field.name, options] as const;
      }),
    )
      .then((entries) => setLookups(Object.fromEntries(entries)))
      .catch(() => setLookups({}));
  }, [view]);

  const categoryOptions = useMemo(() => {
    const values = new Set(rows.map((row) => String(row.category ?? "")).filter(Boolean));
    return [...values].sort().map((value) => ({ value, label: value }));
  }, [rows]);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    const keys = view.searchKeys?.length ? view.searchKeys : ["code", "name", "full_name", "title", "email"];
    return rows
      .filter((row) => {
        if (text) {
          const haystack = keys.map((key) => String(row[key] ?? "")).join(" ").toLowerCase();
          if (!haystack.includes(text) && !JSON.stringify(row).toLowerCase().includes(text)) return false;
        }
        for (const [key, value] of Object.entries(filters)) {
          if (!value) continue;
          if (String(row[key] ?? "") !== value) return false;
        }
        if (view.dateField && (fromDate || toDate)) {
          const raw = String(row[view.dateField] ?? "").slice(0, 10);
          if (fromDate && raw < fromDate) return false;
          if (toDate && raw > toDate) return false;
        }
        return true;
      })
      .sort((left, right) => {
        const a = String(left[sortKey] ?? "");
        const b = String(right[sortKey] ?? "");
        return sortDir === "asc" ? a.localeCompare(b, "es", { numeric: true }) : b.localeCompare(a, "es", { numeric: true });
      });
  }, [rows, query, filters, fromDate, toDate, sortKey, sortDir, view]);

  useEffect(() => {
    setPage(1);
  }, [query, filters, fromDate, toDate, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortDir((value) => (value === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir("asc");
  }

  function openCreate() {
    setCurrent(null);
    setFormMode("create");
  }

  function openEdit(row: Row) {
    setCurrent(row);
    setFormMode("edit");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const hasFile = view.fields.some((field) => field.type === "file");
    const body: Record<string, string | boolean | number[]> = {};
    const data = new FormData();
    view.fields.forEach((field) => {
      if (field.type === "multilookup") {
        const values = form.getAll(field.name).map((value) => Number(value)).filter(Boolean);
        body[field.name] = values;
        values.forEach((value) => data.append(field.name, String(value)));
        return;
      }
      if (field.type === "file") {
        const file = form.get(field.name);
        if (file instanceof File && file.size > 0) data.append(field.name, file);
        return;
      }
      const value = String(form.get(field.name) || "").trim();
      if (!value) return;
      if (field.name === "is_active") {
        body[field.name] = value === "true";
        data.append(field.name, value);
        return;
      }
      body[field.name] = value;
      data.append(field.name, value);
    });
    setSaving(true);
    try {
      const payload = hasFile ? data : JSON.stringify(body);
      if (formMode === "edit" && current?.id) {
        await api(`${view.endpoint}${current.id}/`, { method: "PATCH", body: payload });
        setSuccess("Registro actualizado correctamente.");
      } else {
        const created = await api<Row>(view.endpoint, { method: "POST", body: payload });
        setSuccess("Registro creado correctamente.");
        if (config.key === "hr" && created?.id) {
          setFormMode(null);
          setCurrent(null);
          navigate(`/personal/${created.id}`);
          return;
        }
      }
      setFormMode(null);
      setCurrent(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete?.id) return;
    setSaving(true);
    try {
      await api(`${view.endpoint}${pendingDelete.id}/`, { method: "DELETE" });
      setSuccess("Registro dado de baja. El historial se conserva y la ID no se reutilizará.");
      setPendingDelete(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el registro.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {embedded ? (
          <p className="text-sm font-semibold text-sea">{config.title}</p>
        ) : (
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">{SYSTEM_KEYS.has(config.key) ? "Sistema" : ADMIN_KEYS.has(config.key) ? "Administración" : "Operaciones"}</p>
            <h1 className="mt-1 text-3xl font-bold text-navy">{config.title}</h1>
          </div>
        )}
        {can(config.key, "create") && (
          <Button onClick={openCreate}>
            <Plus size={16} /> Nuevo registro
          </Button>
        )}
      </div>

      {views.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {views.map((item) => (
            <button
              key={item.id}
              className={`rounded-full px-4 py-2 text-sm font-bold ${item.id === view.id ? "bg-navy text-white" : "border border-[#d7e3ea] bg-white text-navy"}`}
              onClick={() => setTabId(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-3 rounded-3xl border border-[#d7e3ea] bg-white p-4 md:grid-cols-2 xl:grid-cols-4">
        <label className="relative md:col-span-2">
          <Search size={16} className="absolute left-3 top-3.5 text-[#5b717a]" />
          <input
            className="w-full rounded-xl border border-[#d7e3ea] bg-white py-3 pl-9 pr-4 outline-none focus:border-aqua"
            placeholder="Buscar por ID o nombre"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {view.filters?.map((filter) => {
          const options = filter.options || (filter.key === "category" ? categoryOptions : []);
          return (
            <select
              key={filter.key}
              className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm"
              value={filters[filter.key] || ""}
              onChange={(event) => setFilters((currentFilters) => ({ ...currentFilters, [filter.key]: event.target.value }))}
            >
              <option value="">{filter.label}</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          );
        })}
        {view.dateField && (
          <>
            <input type="date" className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            <input type="date" className="rounded-xl border border-[#d7e3ea] px-3 py-3 text-sm" value={toDate} onChange={(event) => setToDate(event.target.value)} />
          </>
        )}
      </div>

      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-3xl border border-[#d7e3ea] bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-foam text-sea">
            <tr>
              {view.columns.map((column) => (
                <th key={column.key} className="cursor-pointer px-4 py-3 font-bold" onClick={() => toggleSort(column.key)}>
                  <span className="inline-flex items-center gap-1">
                    {column.label}
                    {sortKey === column.key ? (sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="opacity-40" />}
                  </span>
                </th>
              ))}
              <th className="px-4 py-3 font-bold">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td className="px-4 py-8 text-[#5b717a]" colSpan={view.columns.length + 1}>{view.empty}</td>
              </tr>
            ) : (
              pageRows.map((row, index) => (
                <tr key={String(row.id ?? index)} className="border-t border-[#eef3f6] transition hover:bg-foam">
                  {view.columns.map((column) => (
                    <td key={column.key} className={`px-4 py-3 ${column.key === "code" ? "whitespace-nowrap font-semibold text-navy" : ""}`}>{formatValue(row[column.key])}</td>
                  ))}
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="flex gap-1">
                      <button className="rounded-full p-2 text-sea transition hover:bg-white" title="Ver detalle" onClick={() => {
                        if (view.detailPath && row.id) navigate(`${view.detailPath}/${row.id}`);
                        else setDetail(row);
                      }}>
                        <Eye size={16} />
                      </button>
                      {can(config.key, "edit") && (
                        <button className="rounded-full p-2 text-sea transition hover:bg-white" title="Editar" onClick={() => openEdit(row)}>
                          <Pencil size={16} />
                        </button>
                      )}
                      {can(config.key, "delete") && (
                        <button className="rounded-full p-2 text-red-700 transition hover:bg-white" title="Eliminar" onClick={() => setPendingDelete(row)}>
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#5b717a]">
          <p>{filtered.length} registro{filtered.length === 1 ? "" : "s"} · página {currentPage} de {pageCount}</p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
              <ChevronLeft size={14} /> Anterior
            </Button>
            <Button variant="secondary" size="sm" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>
              Siguiente <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(formMode)}
        onOpenChange={(open) => { if (!open) setFormMode(null); }}
        title={formMode === "edit" ? "Editar registro" : "Nuevo registro"}
        description={formMode === "edit" && current?.code ? `ID ${String(current.code)}` : "La ID se asignará automáticamente al guardar."}
        className="max-w-3xl"
      >
        <form onSubmit={onSubmit} className="mt-4 grid gap-5">
          {groupFields(view.fields).map((section) => (
            <section key={section.title} className="grid gap-3 rounded-2xl bg-foam/70 p-4">
              <h3 className="text-sm font-bold text-navy">{section.title}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {section.fields.map((field) => (
                  <div key={field.name} className={field.type === "textarea" || field.type === "multilookup" ? "md:col-span-2" : ""}>
                    <FieldInput field={field} lookups={lookups} value={current?.[field.name]} />
                  </div>
                ))}
              </div>
            </section>
          ))}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setFormMode(null)}>Cancelar</Button>
            <Button disabled={saving}>{saving ? "Guardando…" : "Guardar"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(detail)} onOpenChange={(open) => { if (!open) setDetail(null); }} title={`Detalle ${String(detail?.code || "")}`}>
        {detail && (
          <>
            <dl className="mt-4 grid gap-3 md:grid-cols-2">
              {Object.entries(detail)
                .filter(([, value]) => value !== null && typeof value !== "object")
                .map(([key, value]) => (
                  <div key={key} className="rounded-2xl bg-foam px-3 py-2">
                    <dt className="text-xs font-bold uppercase tracking-wide text-sea">{labelFor(key)}</dt>
                    <dd className="mt-1 text-sm">{formatValue(value)}</dd>
                  </div>
                ))}
            </dl>
            <div className="mt-5 flex justify-end gap-2">
              {can(config.key, "edit") && (
                <Button variant="secondary" onClick={() => { openEdit(detail); setDetail(null); }}>Editar</Button>
              )}
              <Button onClick={() => setDetail(null)}>Cerrar</Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={Boolean(pendingDelete)} onOpenChange={(open) => { if (!open) setPendingDelete(null); }} title="Confirmar baja" className="max-w-md">
        {pendingDelete && (
          <>
            <p className="mt-3 text-sm text-[#5b717a]">
              Vas a dar de baja {String(pendingDelete.code || pendingDelete.email || pendingDelete.name || "este registro")}.
              El registro dejará de aparecer en el listado, se conservará el historial y la ID no se reutilizará.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPendingDelete(null)}>Cancelar</Button>
              <Button variant="danger" disabled={saving} onClick={confirmDelete}>
                {saving ? "Procesando…" : "Confirmar baja"}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

function FieldInput({
  field,
  lookups,
  value,
}: {
  field: Field;
  lookups: Record<string, { value: string; label: string }[]>;
  value: unknown;
}) {
  const initial = formatInput(field, value);
  return (
    <label className="grid gap-1 text-sm font-semibold text-sea">
      {field.label}{field.required || (field.type === "lookup" && field.required !== false) ? " *" : ""}
      {field.type === "textarea" ? (
        <textarea name={field.name} defaultValue={initial} required={field.required} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" rows={3} />
      ) : field.type === "file" ? (
        <input name={field.name} type="file" className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
      ) : field.type === "multilookup" ? (
        <select name={field.name} multiple defaultValue={Array.isArray(value) ? value.map(String) : []} className="min-h-28 rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
          {(lookups[field.name] || []).map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      ) : field.type === "select" || field.type === "lookup" ? (
        <select name={field.name} defaultValue={initial} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" required={field.type === "lookup" && field.required !== false}>
          <option value="">{field.type === "lookup" ? "Seleccionar" : "Seleccionar"}</option>
          {(field.type === "lookup" ? lookups[field.name] : field.options)?.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      ) : (
        <input name={field.name} type={field.type || "text"} defaultValue={initial} required={field.required} onInput={isRutField(field.name) ? (event) => { event.currentTarget.value = sanitizeRutInput(event.currentTarget.value); } : undefined} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
      )}
    </label>
  );
}

function formatInput(field: Field, value: unknown) {
  if (value === null || value === undefined) return "";
  if (field.name === "is_active") return value === true || value === "true" ? "true" : "false";
  if (field.type === "datetime-local") return String(value).slice(0, 16);
  return String(value);
}

function groupFields(fields: Field[]) {
  const sections = [
    { title: "Identificación", fields: [] as Field[] },
    { title: "Contacto", fields: [] as Field[] },
    { title: "Datos operativos", fields: [] as Field[] },
    { title: "Observaciones", fields: [] as Field[] },
    { title: "Documentos", fields: [] as Field[] },
  ];
  fields.forEach((field) => {
    if (IDENTITY.has(field.name)) sections[0].fields.push(field);
    else if (CONTACT.has(field.name)) sections[1].fields.push(field);
    else if (field.type === "file") sections[4].fields.push(field);
    else if (field.type === "textarea" || field.name === "notes" || field.name === "observations") sections[3].fields.push(field);
    else sections[2].fields.push(field);
  });
  return sections.filter((section) => section.fields.length > 0);
}

function formatValue(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  const labels: Record<string, string> = {
    active: "Activo",
    leave: "Licencia",
    suspended: "Suspendido",
    ended: "Desvinculado",
    draft: "Borrador",
    expired: "Vencido",
    pending: "Pendiente",
    signed: "Firmado",
    rejected: "Rechazado",
    indefinite: "Indefinido",
    fixed: "Plazo fijo",
    operational: "Operativo",
    maintenance: "Mantención",
    stopped: "Detenido",
    assigned: "Asignado",
    in_progress: "En ejecución",
    review: "En revisión",
    observed: "Observado",
    approved: "Aprobado",
    done: "Finalizado",
    low: "Baja",
    medium: "Media",
    high: "Alta",
    urgent: "Urgente",
    open: "Abierto",
    calculated: "Calculado",
    closed: "Cerrado",
    dispatched: "Despachada",
    received: "Recepcionada",
    delivered: "Entregada",
    in: "Ingreso",
    out: "Salida",
    transfer: "Traslado",
  };
  const key = String(value);
  if (labels[key]) return <Badge tone={statusTone(key)}>{labels[key]}</Badge>;
  return key;
}

function labelFor(key: string) {
  const labels: Record<string, string> = {
    id: "ID interno",
    code: "ID",
    full_name: "Nombre",
    first_name: "Nombres",
    last_name: "Apellidos",
    rut: "RUT",
    email: "Correo",
    phone: "Teléfono",
    address: "Domicilio",
    position: "Cargo",
    area: "Área",
    city: "Ciudad",
    category: "Categoría",
    position_detail: "Cargo propio detalles",
    sea_experience: "Experiencia agua mar",
    freshwater_experience: "Experiencia agua dulce",
    status: "Estado",
    notes: "Notas",
    created_at: "Creado",
    updated_at: "Actualizado",
    created_by_name: "Creado por",
    updated_by_name: "Actualizado por",
    is_deleted: "Dado de baja",
    is_active: "Activo",
    name: "Nombre",
    location: "Ubicación",
    farm_name: "Centro",
    pontoon_name: "Pontón",
    employee_name: "Trabajador",
    role_name: "Perfil",
  };
  return labels[key] || key.replaceAll("_", " ");
}
