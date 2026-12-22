import {
  BookOpen,
  Boxes,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Settings,
  Ship,
  Users,
  Wallet,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import type { ModuleKey } from "../types";

type NavItem = {
  to: string;
  label: string;
  modules: ModuleKey[];
  icon: typeof Users;
};

const ADMIN_ITEMS: NavItem[] = [
  { to: "/personal", label: "Gestión de Personal", modules: ["hr", "contracts"], icon: Users },
  { to: "/remuneraciones", label: "Remuneraciones", modules: ["payroll"], icon: Wallet },
];

const SYSTEM_ITEMS: NavItem[] = [
  { to: "/seguridad", label: "Seguridad y usuarios", modules: ["users", "audit"], icon: Settings },
  { to: "/configuracion", label: "Configuración", modules: ["settings"], icon: Settings },
];

const OPS_ITEMS: NavItem[] = [
  { to: "/pontones", label: "Centros y pontones", modules: ["pontoons"], icon: Ship },
  { to: "/bitacoras", label: "Bitácora y trabajos", modules: ["logbooks", "work_orders"], icon: BookOpen },
  { to: "/inventario", label: "Inventario y entregas", modules: ["inventory", "deliveries"], icon: Boxes },
];

function isActivePath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

const CRUMBS: Record<string, string> = {
  "/": "Dashboard",
  "/personal": "Gestión de personal",
  "/remuneraciones": "Remuneraciones",
  "/seguridad": "Seguridad y usuarios",
  "/configuracion": "Configuración",
  "/pontones": "Centros y pontones",
  "/bitacoras": "Bitácora y trabajos",
  "/inventario": "Inventario y entregas",
};

function crumbsFor(pathname: string) {
  if (pathname.startsWith("/personal/")) return [{ to: "/personal", label: "Gestión de personal" }, { to: pathname, label: "Ficha del trabajador" }];
  const label = CRUMBS[pathname] || "Intranet";
  return pathname === "/" ? [{ to: "/", label }] : [{ to: "/", label: "Dashboard" }, { to: pathname, label }];
}

export function AppLayout() {
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("enjamarine.sidebar") === "collapsed");
  const adminItems = useMemo(() => ADMIN_ITEMS.filter((item) => item.modules.some((module) => can(module))), [can]);
  const opsItems = useMemo(() => OPS_ITEMS.filter((item) => item.modules.some((module) => can(module))), [can]);
  const systemItems = useMemo(() => SYSTEM_ITEMS.filter((item) => item.modules.some((module) => can(module))), [can]);
  const adminActive = adminItems.some((item) => isActivePath(location.pathname, item.to));
  const opsActive = opsItems.some((item) => isActivePath(location.pathname, item.to));
  const systemActive = systemItems.some((item) => isActivePath(location.pathname, item.to));
  const [adminOpen, setAdminOpen] = useState(true);
  const [opsOpen, setOpsOpen] = useState(true);
  const [systemOpen, setSystemOpen] = useState(true);

  useEffect(() => {
    if (adminActive) setAdminOpen(true);
    if (opsActive) setOpsOpen(true);
    if (systemActive) setSystemOpen(true);
    setOpen(false);
  }, [adminActive, opsActive, systemActive, location.pathname]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      localStorage.setItem("enjamarine.sidebar", value ? "expanded" : "collapsed");
      return !value;
    });
  }

  return (
    <div className={`min-h-screen bg-[#f4f7f8] lg:grid ${collapsed ? "lg:grid-cols-[88px_1fr]" : "lg:grid-cols-[280px_1fr]"}`}>
      <aside className={`fixed inset-y-0 left-0 z-30 w-[280px] border-r border-white/10 bg-navy text-white shadow-[12px_0_40px_rgba(8,38,61,.12)] transition-transform duration-300 lg:static lg:w-auto ${open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="flex h-full flex-col px-3 py-5">
          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between"} px-2`}>
            {!collapsed && (
              <div className="flex items-center gap-3">
                <img src="/img/logo-mark-light.png" alt="" className="h-10 w-10 object-contain" />
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-mint">ENJAMARINE</p>
                  <h1 className="mt-1 text-lg font-bold">Intranet</h1>
                </div>
              </div>
            )}
            <button className="hidden rounded-xl p-2 text-white/70 hover:bg-white/10 lg:inline-flex" onClick={toggleCollapsed} aria-label={collapsed ? "Expandir menú" : "Contraer menú"}>
              <PanelLeft size={18} />
            </button>
          </div>

          <nav className="mt-6 grid gap-4 overflow-y-auto pr-1">
            {can("dashboard") && (
              <NavLink
                to="/"
                end
                title="Dashboard"
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition ${isActive ? "bg-white text-navy shadow-sm" : "text-white/80 hover:bg-white/10"} ${collapsed ? "justify-center" : ""}`
                }
              >
                <LayoutDashboard size={18} />
                {!collapsed && "Dashboard"}
              </NavLink>
            )}

            {adminItems.length > 0 && (
              <NavGroup
                title="Administración"
                open={adminOpen || collapsed}
                collapsed={collapsed}
                onToggle={() => setAdminOpen((value) => !value)}
                items={adminItems}
                pathname={location.pathname}
              />
            )}

            {opsItems.length > 0 && (
              <NavGroup
                title="Operaciones"
                open={opsOpen || collapsed}
                collapsed={collapsed}
                onToggle={() => setOpsOpen((value) => !value)}
                items={opsItems}
                pathname={location.pathname}
              />
            )}

            {systemItems.length > 0 && (
              <NavGroup
                title="Sistema"
                open={systemOpen || collapsed}
                collapsed={collapsed}
                onToggle={() => setSystemOpen((value) => !value)}
                items={systemItems}
                pathname={location.pathname}
              />
            )}
          </nav>

          <div className="mt-auto border-t border-white/10 pt-4">
            {!collapsed && (
              <div className="mb-2 px-2">
                <p className="truncate text-sm font-bold">{user?.first_name} {user?.last_name}</p>
                <p className="truncate text-xs text-white/55">{user?.role_name || user?.account_type_label || user?.rut || user?.email}</p>
              </div>
            )}
            <button className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 ${collapsed ? "justify-center" : ""}`} onClick={() => logout()} title="Cerrar sesión">
              <LogOut size={18} />
              {!collapsed && "Cerrar sesión"}
            </button>
          </div>
        </div>
      </aside>

      {open && <button className="fixed inset-0 z-20 bg-navy/40 lg:hidden" onClick={() => setOpen(false)} aria-label="Cerrar menú" />}

      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#d7e3ea] bg-white/90 px-4 py-3 backdrop-blur lg:px-8">
          <button className="rounded-full p-2 text-navy lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menú">
            <Menu size={20} />
          </button>
          <nav className="hidden min-w-0 flex-1 px-4 text-sm text-[#5b717a] lg:block" aria-label="Migas de pan">
            {crumbsFor(location.pathname).map((item, index, list) => (
              <span key={item.to}>
                {index > 0 && <span className="px-2">/</span>}
                {index === list.length - 1 ? <span className="font-semibold text-navy">{item.label}</span> : <NavLink to={item.to} className="hover:text-navy">{item.label}</NavLink>}
              </span>
            ))}
          </nav>
          <div className="ml-auto min-w-0 text-right">
            <p className="truncate text-sm font-bold text-navy lg:hidden">{crumbsFor(location.pathname).at(-1)?.label}</p>
            <p className="hidden text-sm font-bold text-navy lg:block">{user?.first_name} {user?.last_name}</p>
            <p className="hidden text-xs text-[#5b717a] lg:block">{user?.rut || user?.email}</p>
          </div>
        </header>
        <main className="px-4 py-6 lg:px-8">
          <div className="w-full">
            <AnimatePresence mode="wait">
              <motion.div
                key={location.pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
              >
                <Outlet />
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>
    </div>
  );
}

function NavGroup({
  title,
  open,
  collapsed,
  onToggle,
  items,
  pathname,
}: {
  title: string;
  open: boolean;
  collapsed: boolean;
  onToggle: () => void;
  items: NavItem[];
  pathname: string;
}) {
  return (
    <section>
      <button className={`flex w-full items-center justify-between rounded-2xl px-3 py-2 text-left text-[11px] font-bold uppercase tracking-[0.18em] text-mint ${collapsed ? "hidden" : ""}`} onClick={onToggle}>
        {title}
        <ChevronDown size={16} className={`transition ${open ? "rotate-0" : "-rotate-90"}`} />
      </button>
      {open && (
        <div className="mt-1 grid gap-1">
          {items.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition ${active ? "bg-white text-navy shadow-sm" : "text-white/80 hover:bg-white/10"} ${collapsed ? "justify-center" : ""}`}
              >
                <Icon size={18} />
                {!collapsed && item.label}
              </NavLink>
            );
          })}
        </div>
      )}
    </section>
  );
}
