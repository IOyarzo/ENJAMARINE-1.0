import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";
import { MODULES } from "../modules";
import { AuditPage } from "./AuditPage";
import { DeliveryFlowPage } from "./DeliveryFlowPage";
import { LogbookPage } from "./LogbookPage";
import { ModulePage } from "./ModulePage";
import { SettingsPage } from "./SettingsPage";
import { UsersPage } from "./UsersPage";

function Tabs({ tabs, current, onChange }: { tabs: { id: string; label: string }[]; current: string; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className={`rounded-full px-4 py-2 text-sm font-bold ${tab.id === current ? "bg-navy text-white" : "border border-[#d7e3ea] bg-white text-navy"}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function SecurityHubPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = useMemo(
    () => [
      ...(can("users") ? [{ id: "usuarios", label: "Usuarios y permisos" }] : []),
      ...(can("audit") ? [{ id: "auditoria", label: "Auditoría" }] : []),
    ],
    [can],
  );
  const current = tabs.some((tab) => tab.id === params.get("seccion")) ? String(params.get("seccion")) : tabs[0]?.id;

  if (!current) return <p className="text-[#5b717a]">No tienes módulos habilitados en Seguridad y usuarios.</p>;

  return (
    <div className="grid gap-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Administración</p>
        <h1 className="mt-1 text-3xl font-bold text-navy">Seguridad y usuarios</h1>
        <p className="mt-2 text-sm text-[#5b717a]">Cuentas, roles, permisos e historial de acciones.</p>
      </div>
      <Tabs tabs={tabs} current={current} onChange={(id) => setParams({ seccion: id })} />
      {current === "usuarios" ? <UsersPage embedded /> : <AuditPage embedded />}
    </div>
  );
}

export function SettingsHubPage() {
  return (
    <div className="grid gap-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Administración</p>
        <h1 className="mt-1 text-3xl font-bold text-navy">Configuración</h1>
        <p className="mt-2 text-sm text-[#5b717a]">Datos legales y de contacto de la empresa.</p>
      </div>
      <SettingsPage embedded />
    </div>
  );
}

export function OperationsHubPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const workConfig = MODULES.find((item) => item.key === "work_orders");
  const tabs = useMemo(
    () => [
      ...(can("logbooks") ? [{ id: "bandeja", label: "Bandeja de trabajos" }] : []),
      ...(can("work_orders") ? [{ id: "ordenes", label: "Órdenes de trabajo" }] : []),
    ],
    [can],
  );
  const current = tabs.some((tab) => tab.id === params.get("vista")) ? String(params.get("vista")) : tabs[0]?.id;

  if (!current) return <p className="text-[#5b717a]">No tienes módulos habilitados en Bitácora y trabajos.</p>;

  return (
    <div className="grid gap-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Operaciones</p>
        <h1 className="mt-1 text-3xl font-bold text-navy">Bitácora y trabajos</h1>
        <p className="mt-2 text-sm text-[#5b717a]">Asigna el trabajo una sola vez. La bitácora conserva un registro compartido y cada trabajador mantiene su participación.</p>
      </div>
      <Tabs tabs={tabs} current={current} onChange={(id) => setParams({ vista: id })} />
      {current === "bandeja" ? <LogbookPage embedded /> : workConfig ? <ModulePage embedded config={workConfig} /> : null}
    </div>
  );
}

export function WarehouseHubPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const inventory = MODULES.find((item) => item.key === "inventory");
  const deliveries = MODULES.find((item) => item.key === "deliveries");
  const tabs = useMemo(
    () => [
      ...(can("deliveries", "create") ? [{ id: "flujo", label: "Nueva entrega" }] : []),
      ...(can("inventory") ? [{ id: "productos", label: "Productos" }] : []),
      ...(can("inventory") ? [{ id: "movimientos", label: "Movimientos" }] : []),
      ...(can("deliveries") ? [{ id: "entregas", label: "Entregas" }] : []),
      ...(can("deliveries") ? [{ id: "solicitudes", label: "Solicitudes" }] : []),
      ...(can("inventory") ? [{ id: "gastos", label: "Gastos" }] : []),
      ...(can("inventory") ? [{ id: "bodegas", label: "Bodegas" }] : []),
    ],
    [can],
  );
  const current = tabs.some((tab) => tab.id === params.get("seccion")) ? String(params.get("seccion")) : tabs[0]?.id;
  const inventoryTabId = ({ productos: "products", movimientos: "movements", gastos: "expenses", bodegas: "warehouses" } as Record<string, string>)[current];
  const inventoryTab = inventory?.tabs?.find((tab) => tab.id === inventoryTabId);
  const deliveryTab = deliveries?.tabs?.find((tab) => tab.id === (current === "entregas" ? "deliveries" : current === "solicitudes" ? "requests" : ""));

  if (!current) return <p className="text-[#5b717a]">No tienes módulos habilitados en Inventario y entregas.</p>;

  return (
    <div className="grid gap-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Operaciones</p>
        <h1 className="mt-1 text-3xl font-bold text-navy">Inventario y entregas</h1>
        <p className="mt-2 text-sm text-[#5b717a]">Registra el material, el solicitante y el pontón en un solo flujo. Al recepcionar, el stock se actualiza solo.</p>
      </div>
      <Tabs tabs={tabs} current={current} onChange={(id) => setParams({ seccion: id })} />
      {current === "flujo" && <DeliveryFlowPage />}
      {inventory && inventoryTab && current !== "flujo" && current !== "entregas" && current !== "solicitudes" && (
        <ModulePage embedded config={{ ...inventory, ...inventoryTab, tabs: undefined, title: inventoryTab.label }} />
      )}
      {deliveries && deliveryTab && (
        <ModulePage embedded config={{ ...deliveries, ...deliveryTab, tabs: undefined, title: deliveryTab.label }} />
      )}
    </div>
  );
}
