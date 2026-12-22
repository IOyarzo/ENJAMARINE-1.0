import { MODULES, type ModuleConfig } from "../modules";
import { ModulePage } from "./ModulePage";

const HR_CONFIG = MODULES.find((item) => item.key === "hr") as ModuleConfig;

export function PersonnelPage() {
  return (
    <div className="grid gap-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Administración</p>
        <h1 className="mt-1 text-3xl font-bold text-navy">Gestión de Personal</h1>
        <p className="mt-2 text-sm text-[#5b717a]">
          Crea la ficha y continúa en el mismo lugar: datos, contrato, firmas y cuenta de portal con RUT y contraseña. Puedes retomar el proceso después sin perder lo ya registrado.
        </p>
      </div>
      <ModulePage embedded config={{ ...HR_CONFIG, title: "Trabajadores" }} />
    </div>
  );
}
