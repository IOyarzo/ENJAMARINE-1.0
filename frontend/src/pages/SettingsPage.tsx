import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "../api";
import { useAuth } from "../auth";
import { isRutField, sanitizeRutInput } from "../rut";

type Profile = {
  legal_name: string;
  rut: string;
  address: string;
  city: string;
  email: string;
  representative_name: string;
  representative_rut: string;
  representative_role: string;
};

const EMPTY: Profile = {
  legal_name: "",
  rut: "",
  address: "",
  city: "",
  email: "",
  representative_name: "",
  representative_rut: "",
  representative_role: "",
};

export function SettingsPage({ embedded = false }: { embedded?: boolean }) {
  const { can } = useAuth();
  const [form, setForm] = useState<Profile>(EMPTY);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<Profile>("/api/company-profile/")
      .then(setForm)
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar la configuración."));
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const saved = await api<Profile>("/api/company-profile/", { method: "PATCH", body: JSON.stringify(form) });
      setForm(saved);
      setSuccess("Configuración actualizada.");
      toast.success("Configuración actualizada.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo guardar la configuración.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-5">
      {!embedded && (
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Sistema</p>
          <h1 className="mt-1 text-3xl font-bold text-navy">Configuración y seguridad</h1>
        </div>
      )}
      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <form onSubmit={onSubmit} className="grid gap-4 rounded-3xl border border-[#d7e3ea] bg-white p-6 shadow-sm md:grid-cols-2">
        <div className="md:col-span-2">
          <h2 className="text-lg font-bold text-navy">Datos de la empresa</h2>
          <p className="mt-1 text-sm text-[#5b717a]">Identidad legal y contacto institucional.</p>
        </div>
        {([
          ["legal_name", "Razón social"],
          ["rut", "RUT empresa"],
          ["address", "Dirección"],
          ["city", "Ciudad"],
          ["email", "Correo"],
        ] as const).map(([key, label]) => (
          <label key={key} className="grid gap-2 text-sm font-semibold text-sea">
            {label}
            <input
              className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink"
              value={form[key]}
              disabled={!can("settings", "edit")}
              onChange={(event) => setForm({ ...form, [key]: isRutField(key) ? sanitizeRutInput(event.target.value) : event.target.value })}
            />
          </label>
        ))}
        <div className="md:col-span-2 mt-2 border-t border-[#eef3f6] pt-4">
          <h2 className="text-lg font-bold text-navy">Representación legal</h2>
        </div>
        {([
          ["representative_name", "Representante legal"],
          ["representative_rut", "RUT representante"],
          ["representative_role", "Cargo representante"],
        ] as const).map(([key, label]) => (
          <label key={key} className="grid gap-2 text-sm font-semibold text-sea">
            {label}
            <input
              className="rounded-xl border border-[#d7e3ea] px-3 py-2.5 font-medium text-ink"
              value={form[key]}
              disabled={!can("settings", "edit")}
              onChange={(event) => setForm({ ...form, [key]: isRutField(key) ? sanitizeRutInput(event.target.value) : event.target.value })}
            />
          </label>
        ))}
        {can("settings", "edit") && (
          <div className="md:col-span-2">
            <button className="rounded-full bg-navy px-4 py-2.5 text-sm font-bold text-white" disabled={saving}>{saving ? "Guardando…" : "Guardar configuración"}</button>
          </div>
        )}
      </form>
    </div>
  );
}
