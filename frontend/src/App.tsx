import type { ReactNode } from "react";
import { Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import { firstAllowedPath } from "./access";
import { useAuth } from "./auth";
import { AppLayout } from "./layout/AppLayout";
import { MODULES } from "./modules";
import { ActivatePage } from "./pages/ActivatePage";
import { ContractDetailPage } from "./pages/ContractDetailPage";
import { DashboardPage } from "./pages/DashboardPage";
import { EmployeeFilePage } from "./pages/EmployeeFilePage";
import { OperationsHubPage, SecurityHubPage, SettingsHubPage, WarehouseHubPage } from "./pages/HubPages";
import { LoginPage } from "./pages/LoginPage";
import { ModulePage } from "./pages/ModulePage";
import { PersonnelPage } from "./pages/PersonnelPage";
import type { ModuleKey } from "./types";

function Guard({ module, children }: { module: ModuleKey; children: ReactNode }) {
  return <GuardAny modules={[module]}>{children}</GuardAny>;
}

function GuardAny({ modules, children }: { modules: ModuleKey[]; children: ReactNode }) {
  const { can } = useAuth();
  if (!modules.some((module) => can(module))) {
    const fallback = firstAllowedPath(can);
    if (fallback) return <Navigate to={fallback} replace />;
    return <p className="rounded-3xl bg-white p-6 text-[#5b717a]">No tienes módulos habilitados.</p>;
  }
  return children;
}

function ConfigEntry() {
  const [params] = useSearchParams();
  if (params.get("seccion") === "usuarios") return <Navigate to="/seguridad" replace />;
  if (params.get("seccion") === "auditoria") return <Navigate to="/seguridad?seccion=auditoria" replace />;
  return <Guard module="settings"><SettingsHubPage /></Guard>;
}

function PrivateRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-8 text-[#5b717a]">Cargando sesión…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/activar" element={<ActivatePage />} />
      <Route element={<PrivateRoute />}>
        <Route path="/" element={<Guard module="dashboard"><DashboardPage /></Guard>} />
        <Route path="/personal" element={<GuardAny modules={["hr", "contracts"]}><PersonnelPage /></GuardAny>} />
        <Route path="/personal/:id" element={<GuardAny modules={["hr", "contracts"]}><EmployeeFilePage /></GuardAny>} />
        <Route path="/rrhh" element={<Navigate to="/personal" replace />} />
        <Route path="/contratos" element={<Navigate to="/personal" replace />} />
        {MODULES.filter((config) => !["users", "hr", "logbooks", "contracts", "work_orders", "inventory", "deliveries"].includes(config.key)).map((config) => (
          <Route
            key={config.path}
            path={config.path}
            element={<Guard module={config.key}><ModulePage config={config} /></Guard>}
          />
        ))}
        <Route path="/contratos/:id" element={<Guard module="contracts"><ContractDetailPage /></Guard>} />
        <Route path="/bitacoras" element={<GuardAny modules={["logbooks", "work_orders"]}><OperationsHubPage /></GuardAny>} />
        <Route path="/bitacoras/:id" element={<Navigate to="/bitacoras" replace />} />
        <Route path="/trabajos" element={<Navigate to="/bitacoras?vista=ordenes" replace />} />
        <Route path="/inventario" element={<GuardAny modules={["inventory", "deliveries"]}><WarehouseHubPage /></GuardAny>} />
        <Route path="/entregas" element={<Navigate to="/inventario?seccion=entregas" replace />} />
        <Route path="/usuarios" element={<Navigate to="/seguridad" replace />} />
        <Route path="/auditoria" element={<Navigate to="/seguridad?seccion=auditoria" replace />} />
        <Route path="/seguridad" element={<GuardAny modules={["users", "audit"]}><SecurityHubPage /></GuardAny>} />
        <Route path="/configuracion" element={<ConfigEntry />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
