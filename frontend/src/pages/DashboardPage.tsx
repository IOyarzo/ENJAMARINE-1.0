import { motion } from "motion/react";
import {
  AlertTriangle,
  Boxes,
  ClipboardList,
  FileSignature,
  Ship,
  Users,
  Wallet,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, apiList } from "../api";
import { useAuth } from "../auth";
import { Badge, statusTone } from "../components/ui/badge";

type Dashboard = {
  profile: string;
  cards: Record<string, number>;
  alerts: { id: number; title: string; body?: string; href?: string }[];
  recent_activity: { id: number; summary: string; created_at: string }[];
};

type Job = { status?: string; created_at?: string };
type Movement = { created_at?: string; movement_type?: string };

const LABELS: Record<string, string> = {
  active_workers: "Trabajadores activos",
  pending_users: "Usuarios pendientes",
  active_contracts: "Contratos vigentes",
  expiring_contracts: "Contratos próximos a vencer",
  pending_signatures: "Firmas pendientes",
  payslips_count: "Liquidaciones registradas",
  payroll_net: "Resumen de remuneraciones",
  pontoons_operational: "Pontones operativos",
  pontoons_total: "Pontones registrados",
  pending_jobs: "Trabajos pendientes",
  jobs_unassigned: "Trabajos pendientes de asignación",
  jobs_in_progress: "Trabajos en ejecución",
  jobs_review: "Trabajos pendientes de revisión",
  finished_jobs: "Trabajos finalizados",
  inventory_movements: "Movimientos de inventario",
  low_stock: "Alertas de inventario",
  deliveries_done: "Entregas realizadas",
  deliveries_pending: "Entregas pendientes",
};

const CARD_LINKS: Record<string, string> = {
  active_workers: "/personal",
  pending_users: "/seguridad",
  active_contracts: "/personal",
  expiring_contracts: "/personal",
  pending_signatures: "/personal",
  payslips_count: "/remuneraciones",
  payroll_net: "/remuneraciones",
  pontoons_operational: "/pontones",
  pontoons_total: "/pontones",
  pending_jobs: "/bitacoras",
  jobs_unassigned: "/bitacoras?vista=ordenes",
  jobs_in_progress: "/bitacoras",
  jobs_review: "/bitacoras",
  finished_jobs: "/bitacoras",
  inventory_movements: "/inventario?seccion=movimientos",
  low_stock: "/inventario?seccion=productos",
  deliveries_done: "/inventario?seccion=entregas",
  deliveries_pending: "/inventario?seccion=entregas",
};

const PRIMARY_KEYS = ["jobs_in_progress", "pending_jobs", "active_workers", "pending_signatures", "low_stock", "deliveries_pending"];
const ATTENTION_KEYS = ["pending_jobs", "jobs_unassigned", "jobs_in_progress", "jobs_review", "pending_signatures", "expiring_contracts", "low_stock", "deliveries_pending", "pending_users"];
const GROUPS = [
  { title: "Operación", icon: ClipboardList, keys: ["pending_jobs", "jobs_unassigned", "jobs_in_progress", "jobs_review", "finished_jobs", "pontoons_operational", "pontoons_total"] },
  { title: "Personal", icon: Users, keys: ["active_workers", "active_contracts", "expiring_contracts", "pending_signatures", "pending_users"] },
  { title: "Inventario", icon: Boxes, keys: ["low_stock", "deliveries_pending", "deliveries_done", "inventory_movements"] },
  { title: "Remuneraciones", icon: Wallet, keys: ["payslips_count", "payroll_net"] },
];
const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  assigned: "Asignado",
  in_progress: "En ejecución",
  review: "En revisión",
  observed: "Observado",
  approved: "Aprobado",
  done: "Finalizado",
};
const PIE_COLORS = ["#0b3a62", "#1b8fb0", "#c9852a", "#1f7a4d", "#9f2d2d", "#5b717a"];

function formatCard(key: string, value: number) {
  if (key === "payroll_net") {
    return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
  }
  return String(value);
}

function monthKey(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("es-CL", { month: "short" });
}

function formatWhen(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function cardIcon(key: string) {
  if (key.includes("worker") || key.includes("user") || key.includes("contract")) return Users;
  if (key.includes("stock") || key.includes("deliver") || key.includes("inventory")) return Boxes;
  if (key.includes("signature")) return FileSignature;
  if (key.includes("pontoon")) return Ship;
  if (key.includes("payslip") || key.includes("payroll")) return Wallet;
  if (key.includes("expir") || key.includes("pending")) return AlertTriangle;
  return ClipboardList;
}

export function DashboardPage() {
  const { user, can } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [inbox, setInbox] = useState<{ code: string; title: string; status: string; href: string }[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Dashboard>("/api/dashboard/")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar el panel."));
  }, []);

  useEffect(() => {
    if (can("work_orders")) {
      apiList<Job>("/api/work-orders/").then(setJobs).catch(() => setJobs([]));
    }
    if (can("inventory")) {
      apiList<Movement>("/api/stock-movements/").then(setMovements).catch(() => setMovements([]));
    }
  }, [can]);

  useEffect(() => {
    if (!user?.employee) return;
    const books = can("logbooks")
      ? apiList<{ code: string; title?: string; work_done?: string; status: string }>("/api/logbooks/")
      : Promise.resolve([]);
    const orders = can("work_orders")
      ? apiList<{ code: string; title: string; status: string }>("/api/work-orders/")
      : Promise.resolve([]);
    Promise.all([books, orders])
      .then(([logbooks, workOrders]) => {
        setInbox([
          ...logbooks.map((item) => ({ code: item.code, title: item.title || item.work_done || "Trabajo", status: item.status, href: "/bitacoras" })),
          ...workOrders.map((item) => ({ code: item.code, title: item.title, status: item.status, href: "/bitacoras?vista=ordenes" })),
        ]);
      })
      .catch(() => setInbox([]));
  }, [user?.employee, can]);

  const indicators = useMemo(() => {
    if (!data) return [];
    const keys = Object.keys(data.cards);
    return [
      ...PRIMARY_KEYS.filter((key) => keys.includes(key)),
      ...keys.filter((key) => !PRIMARY_KEYS.includes(key)),
    ];
  }, [data]);

  const attention = indicators.filter((key) => ATTENTION_KEYS.includes(key) && Number(data?.cards[key] || 0) > 0);
  const quiet = indicators.filter((key) => !attention.includes(key));
  const activity = (data?.recent_activity || []).filter((item) => !/cierre de sesión/i.test(item.summary));

  function cardHref(key: string) {
    if (["pending_jobs", "jobs_in_progress", "jobs_review", "finished_jobs"].includes(key) && !can("logbooks")) {
      return "/bitacoras?vista=ordenes";
    }
    return CARD_LINKS[key] || "/";
  }

  function alertHref(alert: { title: string; href?: string }) {
    if (alert.href) return alert.href;
    if (/firma/i.test(alert.title)) return "/personal";
    if (/contrato/i.test(alert.title)) return "/personal";
    if (/stock|inventario/i.test(alert.title)) return "/inventario?seccion=productos";
    if (/trabajo|orden/i.test(alert.title)) return can("logbooks") ? "/bitacoras" : "/bitacoras?vista=ordenes";
    return "";
  }

  const jobStatus = useMemo(() => {
    const counts = new Map<string, number>();
    jobs.forEach((job) => {
      const key = job.status || "pending";
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return [...counts.entries()].map(([status, value]) => ({ name: STATUS_LABELS[status] || status, value, status }));
  }, [jobs]);

  const monthly = useMemo(() => {
    const counts = new Map<string, { trabajos: number; inventario: number }>();
    jobs.forEach((job) => {
      const key = monthKey(job.created_at);
      if (!key) return;
      const current = counts.get(key) || { trabajos: 0, inventario: 0 };
      current.trabajos += 1;
      counts.set(key, current);
    });
    movements.forEach((item) => {
      const key = monthKey(item.created_at);
      if (!key) return;
      const current = counts.get(key) || { trabajos: 0, inventario: 0 };
      current.inventario += 1;
      counts.set(key, current);
    });
    return [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .slice(-6)
      .map(([key, value]) => ({ name: monthLabel(key), ...value }));
  }, [jobs, movements]);

  const grouped = GROUPS.map((group) => ({
    ...group,
    keys: group.keys.filter((key) => quiet.includes(key)),
  })).filter((group) => group.keys.length > 0);

  const jobTotal = jobStatus.reduce((sum, item) => sum + item.value, 0);

  if (error) return <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!data) {
    return (
      <div className="grid gap-4" aria-live="polite" aria-busy="true">
        <p className="text-sm font-semibold text-sea">Cargando panel…</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-28 animate-pulse rounded-3xl bg-white" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <section className="overflow-hidden rounded-[28px] bg-navy px-5 py-6 text-white shadow-[0_18px_40px_rgba(8,38,61,.16)] sm:px-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-mint">Operación ENJAMARINE</p>
            <h1 className="mt-2 text-3xl font-bold text-white">Panel {data.profile}</h1>
            <p className="mt-2 max-w-2xl text-sm text-white/70">Primero lo pendiente. Las cifras salen de los registros vigentes y cada tarjeta abre el módulo correspondiente.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold">{attention.length} pendientes</span>
            {user?.employee && <span className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold">{inbox.length} en tu bandeja</span>}
          </div>
        </div>
      </section>

      {user?.employee && (
        <section className="rounded-[28px] border border-[#d7e3ea] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-navy">Qué tengo hoy</h2>
              <p className="mt-1 text-sm text-[#5b717a]">Trabajos asignados a tu ficha. Ábrelos para registrar ingreso, salida o cumplimiento.</p>
            </div>
            {can("logbooks") && <Link to="/bitacoras" className="text-sm font-semibold text-aqua">Abrir bandeja</Link>}
          </div>
          {inbox.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-foam px-4 py-3 text-sm text-[#5b717a]">No tienes trabajos asignados en este momento.</p>
          ) : (
            <div className="mt-4 grid gap-2">
              {inbox.slice(0, 8).map((item) => (
                <Link key={`${item.href}-${item.code}`} to={item.href} className="flex items-center justify-between gap-3 rounded-2xl bg-[#f7fbfc] px-4 py-3 text-sm transition hover:bg-foam">
                  <span className="min-w-0 truncate"><strong className="text-navy">{item.code}</strong> · {item.title}</span>
                  <Badge tone={statusTone(item.status)}>{STATUS_LABELS[item.status] || item.status}</Badge>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="grid gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-lg font-bold text-navy">Requiere atención</h2>
          <p className="text-sm text-[#5b717a]">{attention.length === 0 ? "Sin pendientes" : `${attention.length} indicadores`}</p>
        </div>
        {attention.length === 0 ? (
          <div className="rounded-[28px] border border-[#d7e3ea] bg-white p-5 text-sm text-[#5b717a] shadow-sm">No hay pendientes en tus indicadores.</div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {attention.map((key, index) => (
              <IndicatorCard key={key} cardKey={key} value={data.cards[key]} href={cardHref(key)} index={index} />
            ))}
          </div>
        )}
      </section>

      {grouped.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg font-bold text-navy">Resto de indicadores</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {grouped.map((group) => {
              const Icon = group.icon;
              return (
                <article key={group.title} className="rounded-[28px] border border-[#d7e3ea] bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2">
                    <span className="grid h-9 w-9 place-items-center rounded-2xl bg-foam text-sea"><Icon size={16} /></span>
                    <h3 className="text-base font-bold text-navy">{group.title}</h3>
                  </div>
                  <div className="grid gap-1">
                    {group.keys.map((key) => (
                      <Link key={key} to={cardHref(key)} className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-sm transition hover:bg-foam">
                        <span className="text-[#5b717a]">{LABELS[key] || key}</span>
                        <strong className="text-navy">{formatCard(key, data.cards[key])}</strong>
                      </Link>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {jobStatus.length > 0 && (
          <section className="rounded-[28px] border border-[#d7e3ea] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-navy">Estados de trabajos</h2>
            <p className="mt-1 text-sm text-[#5b717a]">Distribución actual de las órdenes registradas.</p>
            <div className="mt-4 grid items-center gap-4 sm:grid-cols-[180px_1fr]">
              <div className="relative mx-auto h-44 w-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={jobStatus} dataKey="value" nameKey="name" innerRadius={52} outerRadius={74} paddingAngle={3}>
                      {jobStatus.map((item, index) => <Cell key={item.status} fill={PIE_COLORS[index % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center">
                  <div className="text-center">
                    <strong className="block text-2xl text-navy">{jobTotal}</strong>
                    <span className="text-xs text-[#5b717a]">{jobTotal === 1 ? "orden" : "órdenes"}</span>
                  </div>
                </div>
              </div>
              <div className="grid gap-2">
                {jobStatus.map((item, index) => (
                  <div key={item.status} className="flex items-center justify-between rounded-2xl bg-[#f7fbfc] px-3 py-2 text-sm">
                    <span className="flex items-center gap-2 text-[#5b717a]">
                      <i className="h-2.5 w-2.5 rounded-full" style={{ background: PIE_COLORS[index % PIE_COLORS.length] }} />
                      {item.name}
                    </span>
                    <strong className="text-navy">{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
        {monthly.length > 0 && (
          <section className="rounded-[28px] border border-[#d7e3ea] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-navy">Actividad mensual</h2>
            <p className="mt-1 text-sm text-[#5b717a]">Trabajos y movimientos de inventario creados en cada mes.</p>
            <div className="mt-4 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid stroke="#e7eef1" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: "#5b717a", fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#5b717a", fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="trabajos" name="Trabajos" fill="#0b3a62" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="inventario" name="Inventario" fill="#1b8fb0" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-[28px] border border-[#d7e3ea] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-navy">Notificaciones</h2>
          {data.alerts.length === 0 ? (
            <p className="mt-3 text-sm text-[#5b717a]">No hay alertas pendientes.</p>
          ) : (
            <div className="mt-3 grid gap-2">
              {data.alerts.map((alert) => {
                const href = alertHref(alert);
                const content = (
                  <>
                    <p className="font-semibold text-navy">{alert.title}</p>
                    {alert.body && <p className="mt-1 text-[#5b717a]">{alert.body}</p>}
                  </>
                );
                return href ? (
                  <Link key={alert.id} to={href} className="rounded-2xl bg-[#f7fbfc] px-4 py-3 text-sm transition hover:bg-foam">{content}</Link>
                ) : (
                  <div key={alert.id} className="rounded-2xl bg-[#f7fbfc] px-4 py-3 text-sm">{content}</div>
                );
              })}
            </div>
          )}
        </section>
        <section className="rounded-[28px] border border-[#d7e3ea] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-navy">Actividad reciente</h2>
          {activity.length === 0 ? (
            <p className="mt-3 text-sm text-[#5b717a]">Sin actividad operativa reciente o sin permiso de auditoría.</p>
          ) : (
            <ol className="mt-4 grid gap-0">
              {activity.map((item) => (
                <li key={item.id} className="grid grid-cols-[14px_1fr] gap-3">
                  <span className="relative flex justify-center">
                    <i className="mt-1.5 h-2.5 w-2.5 rounded-full bg-aqua" />
                    <i className="absolute top-4 bottom-0 w-px bg-[#d7e3ea]" />
                  </span>
                  <div className="pb-4">
                    <p className="text-sm text-navy">{item.summary}</p>
                    {formatWhen(item.created_at) && <p className="mt-1 text-xs text-[#5b717a]">{formatWhen(item.created_at)}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function IndicatorCard({ cardKey, value, href, index }: { cardKey: string; value: number; href: string; index: number }) {
  const Icon = cardIcon(cardKey);
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, delay: index * 0.04 }}>
      <Link to={href} className="flex h-full items-center gap-4 rounded-[24px] border border-[#f0d7a8] bg-white p-4 shadow-[0_10px_24px_rgba(8,38,61,.05)] transition hover:-translate-y-0.5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-800">
          <Icon size={18} />
        </span>
        <span className="min-w-0">
          <span className="block text-sm leading-5 text-[#5b717a]">{LABELS[cardKey] || cardKey}</span>
          <strong className="mt-1 block text-3xl leading-none text-navy">{formatCard(cardKey, value)}</strong>
        </span>
      </Link>
    </motion.div>
  );
}
