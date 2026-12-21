import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, apiList } from "../api";
import { useAuth } from "../auth";

type Dashboard = {
  profile: string;
  cards: Record<string, number>;
  alerts: { id: number; title: string; body?: string }[];
  recent_activity: { id: number; summary: string; created_at: string }[];
};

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

const ADMIN_KEYS = ["active_workers", "pending_users", "active_contracts", "expiring_contracts", "pending_signatures", "payslips_count", "payroll_net"];
const OPS_KEYS = ["jobs_unassigned", "jobs_in_progress", "jobs_review", "pending_jobs", "finished_jobs", "pontoons_operational", "pontoons_total", "low_stock", "inventory_movements", "deliveries_pending", "deliveries_done"];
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
  pending_jobs: "/bitacoras?vista=ordenes",
  jobs_unassigned: "/bitacoras?vista=ordenes",
  jobs_in_progress: "/bitacoras?vista=ordenes",
  jobs_review: "/bitacoras?vista=ordenes",
  finished_jobs: "/bitacoras?vista=ordenes",
  inventory_movements: "/inventario?seccion=movimientos",
  low_stock: "/inventario?seccion=productos",
  deliveries_done: "/inventario?seccion=entregas",
  deliveries_pending: "/inventario?seccion=entregas",
};
const CHART_LABELS: Record<string, string> = {
  active_workers: "Trabajadores",
  pending_users: "Usuarios pendientes",
  active_contracts: "Contratos vigentes",
  expiring_contracts: "Por vencer",
  pending_signatures: "Firmas pendientes",
  payslips_count: "Liquidaciones",
  pontoons_operational: "Pontones operativos",
  pontoons_total: "Pontones",
  pending_jobs: "Trabajos pendientes",
  finished_jobs: "Trabajos finalizados",
  inventory_movements: "Movimientos",
  low_stock: "Alertas inventario",
  deliveries_done: "Entregas hechas",
  deliveries_pending: "Entregas pendientes",
};

function formatCard(key: string, value: number) {
  if (key === "payroll_net") {
    return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
  }
  return String(value);
}

export function DashboardPage() {
  const { user, can } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [inbox, setInbox] = useState<{ code: string; title: string; status: string; href: string }[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Dashboard>("/api/dashboard/")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar el panel."));
  }, []);

  useEffect(() => {
    if (!user?.employee) return;
    const jobs = can("logbooks")
      ? apiList<{ code: string; title?: string; work_done?: string; status: string }>("/api/logbooks/")
      : Promise.resolve([]);
    const orders = can("work_orders")
      ? apiList<{ code: string; title: string; status: string }>("/api/work-orders/")
      : Promise.resolve([]);
    Promise.all([jobs, orders])
      .then(([books, workOrders]) => {
        setInbox([
          ...books.map((item) => ({ code: item.code, title: item.title || item.work_done || "Trabajo", status: item.status, href: "/bitacoras" })),
          ...workOrders.map((item) => ({ code: item.code, title: item.title, status: item.status, href: "/bitacoras?vista=ordenes" })),
        ]);
      })
      .catch(() => setInbox([]));
  }, [user?.employee, can]);

  const groups = useMemo(() => {
    if (!data) return [];
    const cards = data.cards;
    return [
      { title: "Administración", keys: ADMIN_KEYS.filter((key) => key in cards) },
      { title: "Operaciones", keys: OPS_KEYS.filter((key) => key in cards) },
    ].filter((group) => group.keys.length > 0);
  }, [data]);

  const chart = useMemo(() => {
    if (!data) return [];
    return Object.entries(data.cards)
      .filter(([key]) => key !== "payroll_net")
      .map(([key, value]) => ({ name: CHART_LABELS[key] || LABELS[key] || key, value }));
  }, [data]);

  if (error) return <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!data) return <p className="text-[#5b717a]">Cargando panel…</p>;

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Dashboard</p>
        <h1 className="mt-1 text-3xl font-bold text-navy">Panel {data.profile}</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#5b717a]">Los indicadores visibles dependen de tus permisos y de los módulos habilitados.</p>
      </div>
      {groups.length === 0 ? (
        <div className="rounded-3xl border border-[#d7e3ea] bg-white p-8 text-[#5b717a] shadow-sm">
          Tu perfil aún no tiene indicadores habilitados.
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.title} className="grid gap-4">
            <h2 className="text-lg font-bold text-navy">{group.title}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {group.keys.map((key, index) => (
                <motion.div
                  key={key}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: index * 0.04 }}
                >
                  <Link to={CARD_LINKS[key] || "/"} className="block rounded-3xl border border-[#d7e3ea] bg-white p-5 shadow-[0_10px_24px_rgba(8,38,61,.05)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_32px_rgba(8,38,61,.08)]">
                    <p className="text-sm text-[#5b717a]">{LABELS[key] || key}</p>
                    <strong className="mt-3 block text-3xl text-navy xl:text-4xl">{formatCard(key, data.cards[key])}</strong>
                    <span className="mt-3 inline-block text-xs font-bold text-aqua">Abrir registros</span>
                  </Link>
                </motion.div>
              ))}
            </div>
          </section>
        ))
      )}
      {user?.employee && (
        <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-navy">Mi bandeja de trabajos</h2>
          <p className="mt-1 text-sm text-[#5b717a]">Asignaciones pendientes, actividades en ejecución y registros anteriores.</p>
          {inbox.length === 0 ? (
            <p className="mt-3 text-sm text-[#5b717a]">No tienes trabajos asignados en este momento.</p>
          ) : (
            inbox.slice(0, 8).map((item) => (
              <Link key={`${item.href}-${item.code}`} to={item.href} className="mt-3 flex items-center justify-between border-t border-[#eef3f6] pt-3 text-sm">
                <span><strong className="text-navy">{item.code}</strong> · {item.title}</span>
                <span className="text-[#5b717a]">{item.status}</span>
              </Link>
            ))
          )}
          {user.employee && can("hr") && (
            <Link to={`/personal/${user.employee}`} className="mt-4 inline-block text-sm font-bold text-sea">Ver mi información autorizada</Link>
          )}
        </section>
      )}
      {chart.length > 0 && (
        <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-navy">Resumen visual</h2>
          <p className="mt-1 text-sm text-[#5b717a]">Valores reales de los indicadores habilitados para tu perfil.</p>
          <div className="mt-4" style={{ height: Math.max(280, chart.length * 32) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                <CartesianGrid stroke="#e7eef1" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: "#5b717a", fontSize: 12 }} />
                <YAxis type="category" dataKey="name" width={148} tick={{ fill: "#5b717a", fontSize: 12 }} />
                <Tooltip cursor={{ fill: "rgba(27,143,176,.08)" }} />
                <Bar dataKey="value" fill="#0b3a62" radius={[0, 8, 8, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-navy">Notificaciones</h2>
          {data.alerts.length === 0 ? (
            <p className="mt-3 text-sm text-[#5b717a]">No hay alertas pendientes.</p>
          ) : (
            data.alerts.map((alert) => (
              <div key={alert.id} className="mt-3 border-t border-[#eef3f6] pt-3 text-sm">
                <p className="font-semibold text-navy">{alert.title}</p>
                {alert.body && <p className="mt-1 text-[#5b717a]">{alert.body}</p>}
              </div>
            ))
          )}
        </section>
        <section className="rounded-3xl border border-[#d7e3ea] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-navy">Actividad reciente</h2>
          {data.recent_activity.length === 0 ? (
            <p className="mt-3 text-sm text-[#5b717a]">Sin actividad registrada o sin permiso de auditoría.</p>
          ) : (
            data.recent_activity.map((item) => (
              <p key={item.id} className="mt-3 border-t border-[#eef3f6] pt-3 text-sm">{item.summary}</p>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
