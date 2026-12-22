import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { api, apiList } from "../api";
import { useAuth } from "../auth";
import { DataTable, SortButton, type DataColumn } from "../components/DataTable";
import { Badge, statusTone } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Modal } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Select } from "../components/ui/select";
import type { Field, ModuleConfig, ModuleView } from "../modules";
import { isRutField, sanitizeRutInput } from "../rut";

type Row = Record<string, unknown>;

const ADMIN_KEYS = new Set(["hr", "contracts", "payroll"]);
const SYSTEM_KEYS = new Set(["users", "audit", "settings"]);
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
  const [error, setError] = useState("");
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [current, setCurrent] = useState<Row | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [lookups, setLookups] = useState<Record<string, { value: string; label: string }[]>>({});
  const schema = useMemo(() => schemaFor(view.fields), [view.fields]);
  const formApi = useForm<Record<string, string>>({
    resolver: zodResolver(schema) as Resolver<Record<string, string>>,
    defaultValues: {},
  });

  async function load(target: ModuleView = view) {
    try {
      setRows(await apiList<Row>(target.endpoint));
      setError("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo cargar el módulo.";
      setError(message);
      toast.error(message);
    }
  }

  useEffect(() => {
    setQuery("");
    setFilters({});
    setFromDate("");
    setToDate("");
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
    return rows.filter((row) => {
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
    });
  }, [rows, query, filters, fromDate, toDate, view]);

  const columns = useMemo<DataColumn[]>(() => [
    ...view.columns.map((column) => ({
      accessorKey: column.key,
      header: ({ column: tableColumn }: { column: { getIsSorted: () => false | "asc" | "desc"; toggleSorting: (desc?: boolean) => void } }) => (
        <SortButton
          label={column.label}
          sorted={tableColumn.getIsSorted()}
          onClick={() => tableColumn.toggleSorting(tableColumn.getIsSorted() === "asc")}
        />
      ),
      cell: ({ getValue }: { getValue: () => unknown }) => formatValue(getValue()),
    })),
    {
      id: "actions",
      header: "Acciones",
      enableSorting: false,
      cell: ({ row }: { row: { original: Row } }) => (
        <div className="flex gap-1">
          <button className="rounded-full p-2 text-sea transition hover:bg-white" title="Ver detalle" onClick={() => {
            if (view.detailPath && row.original.id) navigate(`${view.detailPath}/${row.original.id}`);
            else setDetail(row.original);
          }}>
            <Eye size={16} />
          </button>
          {can(config.key, "edit") && (
            <button className="rounded-full p-2 text-sea transition hover:bg-white" title="Editar" onClick={() => openEdit(row.original)}>
              <Pencil size={16} />
            </button>
          )}
          {can(config.key, "delete") && (
            <button className="rounded-full p-2 text-red-700 transition hover:bg-white" title="Eliminar" onClick={() => setPendingDelete(row.original)}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ),
    },
  ], [can, config.key, navigate, view]);

  function openCreate() {
    setCurrent(null);
    formApi.reset(emptyValues(view.fields));
    setFormMode("create");
  }

  function openEdit(row: Row) {
    setCurrent(row);
    formApi.reset(valuesFromRow(view.fields, row));
    setFormMode("edit");
  }

  async function onSubmit(values: Record<string, string>) {
    const hasFile = view.fields.some((field) => field.type === "file");
    const body: Record<string, string | boolean | number[]> = {};
    const data = new FormData();
    view.fields.forEach((field) => {
      if (field.type === "multilookup") {
        const selected = formApi.getValues(field.name);
        const valuesList = String(selected || "").split(",").map((value) => Number(value)).filter(Boolean);
        body[field.name] = valuesList;
        valuesList.forEach((value) => data.append(field.name, String(value)));
        return;
      }
      if (field.type === "file") {
        const input = document.querySelector<HTMLInputElement>(`input[name="${field.name}"]`);
        const file = input?.files?.[0];
        if (file && file.size > 0) data.append(field.name, file);
        return;
      }
      const value = String(values[field.name] || "").trim();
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
        toast.success("Registro actualizado correctamente.");
      } else {
        const created = await api<Row>(view.endpoint, { method: "POST", body: payload });
        toast.success("Registro creado correctamente.");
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
      const message = err instanceof Error ? err.message : "No se pudo guardar.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete?.id) return;
    setSaving(true);
    try {
      await api(`${view.endpoint}${pendingDelete.id}/`, { method: "DELETE" });
      toast.success("Registro dado de baja. El historial se conserva y la ID no se reutilizará.");
      setPendingDelete(null);
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo eliminar el registro.";
      setError(message);
      toast.error(message);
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
            <Plus size={16} /> {createLabel(config.key, view.id)}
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
          <Input
            className="pl-9"
            placeholder="Buscar por ID o nombre"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {view.filters?.map((filter) => {
          const options = filter.options || (filter.key === "category" ? categoryOptions : []);
          return (
            <Select
              key={filter.key}
              value={filters[filter.key] || ""}
              onChange={(event) => setFilters((currentFilters) => ({ ...currentFilters, [filter.key]: event.target.value }))}
            >
              <option value="">{filter.label}</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
          );
        })}
        {view.dateField && (
          <>
            <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">
              Desde
              <Input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-sea">
              Hasta
              <Input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
          </>
        )}
      </div>

      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <DataTable columns={columns} data={filtered} empty={view.empty} />

      <Modal
        open={Boolean(formMode)}
        onOpenChange={(open) => { if (!open) setFormMode(null); }}
        title={formMode === "edit" ? editLabel(config.key, view.id) : createLabel(config.key, view.id)}
        description={formMode === "edit" && current?.code ? `ID ${String(current.code)}` : "La ID se asignará automáticamente al guardar."}
        className="max-w-3xl"
      >
        <form onSubmit={formApi.handleSubmit(onSubmit)} className="mt-4 grid gap-5">
          {config.key === "payroll" && view.id === "payslips" && (
            <p className="rounded-2xl bg-foam px-4 py-3 text-sm text-navy">
              Líquido estimado: <strong>{formatMoney(estimatedNet(formApi.watch()))}</strong>
              <span className="mt-1 block text-[#5b717a]">Se calcula con sueldo base, asignaciones y horas extra, menos cotización, salud y otros descuentos. El valor definitivo queda al guardar.</span>
            </p>
          )}
          {groupFields(view.fields).map((section) => (
            <section key={section.title} className="grid gap-3 rounded-2xl bg-foam/70 p-4">
              <h3 className="text-sm font-bold text-navy">{section.title}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {section.fields.map((field) => (
                  <div key={field.name} className={field.type === "textarea" || field.type === "multilookup" ? "md:col-span-2" : ""}>
                    <FieldInput field={field} lookups={lookups} formApi={formApi} />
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
              {detailEntries(detail, view).map(([key, value]) => (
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
  formApi,
}: {
  field: Field;
  lookups: Record<string, { value: string; label: string }[]>;
  formApi: ReturnType<typeof useForm<Record<string, string>>>;
}) {
  const error = formApi.formState.errors[field.name]?.message;
  const required = Boolean(field.required || (field.type === "lookup" && field.required !== false));
  return (
    <div className="grid gap-1">
      <Label htmlFor={field.name}>{field.label}{required ? " *" : ""}</Label>
      {field.type === "textarea" ? (
        <textarea id={field.name} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" rows={3} {...formApi.register(field.name)} />
      ) : field.type === "file" ? (
        <input id={field.name} name={field.name} type="file" className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
      ) : field.type === "multilookup" ? (
        <select
          id={field.name}
          multiple
          className="min-h-28 rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink"
          value={String(formApi.watch(field.name) || "").split(",").filter(Boolean)}
          onChange={(event) => formApi.setValue(field.name, [...event.target.selectedOptions].map((option) => option.value).join(","))}
        >
          {(lookups[field.name] || []).map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      ) : field.type === "select" || field.type === "lookup" ? (
        <Select id={field.name} {...formApi.register(field.name)}>
          <option value="">Seleccionar</option>
          {(field.type === "lookup" ? lookups[field.name] : field.options)?.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </Select>
      ) : (
        <Input
          id={field.name}
          type={field.type || "text"}
          {...formApi.register(field.name, {
            onChange: isRutField(field.name) ? (event) => { event.target.value = sanitizeRutInput(event.target.value); } : undefined,
          })}
        />
      )}
      {error && <p className="text-xs font-medium text-red-700">{String(error)}</p>}
    </div>
  );
}

function schemaFor(fields: Field[]) {
  const shape: Record<string, z.ZodType<string>> = {};
  fields.forEach((field) => {
    if (field.type === "file" || field.type === "multilookup") {
      shape[field.name] = z.string().optional().transform((value) => value || "") as unknown as z.ZodType<string>;
      return;
    }
    const required = Boolean(field.required || (field.type === "lookup" && field.required !== false));
    if (field.type === "email") {
      shape[field.name] = required
        ? z.email("Ingresa un correo válido.")
        : z.union([z.literal(""), z.email("Ingresa un correo válido.")]);
      return;
    }
    shape[field.name] = required ? z.string().trim().min(1, `${field.label} es obligatorio.`) : z.string();
  });
  return z.object(shape);
}

function emptyValues(fields: Field[]) {
  return Object.fromEntries(fields.map((field) => [field.name, field.name === "is_active" ? "true" : ""]));
}

function valuesFromRow(fields: Field[], row: Row) {
  return Object.fromEntries(fields.map((field) => {
    const value = row[field.name];
    if (field.name === "is_active") return [field.name, value === true || value === "true" ? "true" : "false"];
    if (field.type === "datetime-local") return [field.name, String(value ?? "").slice(0, 16)];
    if (Array.isArray(value)) return [field.name, value.map(String).join(",")];
    return [field.name, value == null ? "" : String(value)];
  }));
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
  if (/^\d{4}-\d{2}-\d{2}T/.test(key)) {
    const date = new Date(key);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString("es-CL");
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    const [year, month, day] = key.split("-");
    return `${day}-${month}-${year}`;
  }
  return key;
}

function createLabel(key: string, viewId: string) {
  if (key === "hr") return "Nuevo trabajador";
  if (key === "payroll") return viewId === "periods" ? "Nuevo período" : "Nueva liquidación";
  if (key === "pontoons") return viewId === "farms" ? "Nuevo centro" : "Nuevo pontón";
  if (key === "work_orders") return "Nueva orden";
  if (key === "inventory") {
    return ({ products: "Nuevo producto", movements: "Nuevo movimiento", expenses: "Nuevo gasto", warehouses: "Nueva bodega" } as Record<string, string>)[viewId] || "Nuevo registro";
  }
  if (key === "deliveries") return viewId === "requests" ? "Nueva solicitud" : "Nueva entrega";
  return "Nuevo registro";
}

function editLabel(key: string, viewId: string) {
  return createLabel(key, viewId).replace("Nuevo ", "Editar ").replace("Nueva ", "Editar ");
}

function estimatedNet(values: Record<string, string>) {
  const amount = (name: string) => Number(values[name] || 0) || 0;
  return amount("base_salary") + amount("allowances") + amount("overtime_amount") - amount("pension") - amount("health") - amount("other_deductions");
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
}

function detailEntries(detail: Row, view: ModuleView) {
  const preferred = ["code", ...view.columns.map((column) => column.key), ...view.fields.map((field) => field.name), "status", "created_at", "updated_at"];
  const seen = new Set<string>();
  const entries: [string, unknown][] = [];
  for (const key of preferred) {
    if (seen.has(key) || !(key in detail)) continue;
    const value = detail[key];
    if (value === null || value === undefined || value === "" || typeof value === "object") continue;
    if ((key === "farm" && detail.farm_name) || (key === "pontoon" && detail.pontoon_name) || (key === "employee" && detail.employee_name) || (key === "supervisor" && detail.supervisor_name)) continue;
    seen.add(key);
    entries.push([key, value]);
  }
  return entries;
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
    farm: "Centro",
    farm_name: "Centro",
    pontoon_name: "Pontón",
    employee_name: "Trabajador",
    employee_code: "ID trabajador",
    employee_rut: "RUT",
    role_name: "Perfil",
    title: "Trabajo",
    description: "Descripción",
    priority: "Prioridad",
    start_date: "Inicio",
    end_date: "Término",
    supervisor_notes: "Notas del supervisor",
    period_name: "Período",
    base_salary: "Sueldo base",
    allowances: "Asignaciones",
    overtime_hours: "Horas extra",
    overtime_amount: "Monto horas extra",
    pension: "Cotización previsional",
    health: "Salud",
    other_deductions: "Otros descuentos",
    net_pay: "Líquido",
    hired_at: "Fecha de ingreso",
    birth_date: "Fecha de nacimiento",
    nationality: "Nacionalidad",
    min_stock: "Stock mínimo",
    unit: "Unidad",
    quantity: "Cantidad",
    warehouse_name: "Bodega",
    product_name: "Producto",
    requester_name: "Solicitante",
    delivered_by_name: "Entregado por",
  };
  return labels[key] || key.replaceAll("_", " ");
}
