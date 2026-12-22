import { Eye, EyeOff } from "lucide-react";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { Button } from "../components/ui/button";
import { sanitizeRutInput } from "../rut";

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [rut, setRut] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      await login(rut, password);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_0.85fr]">
      <section className="relative hidden overflow-hidden bg-navy text-white lg:flex lg:flex-col lg:justify-end">
        <img src="/img/enjamarine-hero-1920x1080.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#051820] via-[#08263d]/72 to-[#08263d]/28" />
        <div className="relative p-12">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-mint">Portal privado</p>
          <h1 className="mt-4 max-w-lg text-5xl font-bold leading-tight">Gestión operacional ENJAMARINE</h1>
          <p className="mt-4 max-w-md text-white/78">
            Acceso individual para trabajadores autorizados. Cada perfil ve solo los módulos habilitados.
          </p>
        </div>
      </section>
      <section className="flex items-center justify-center bg-[#f4f8f9] p-6">
        <motion.form initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 }} onSubmit={onSubmit} className="w-full max-w-md rounded-[28px] border border-[#d7e3ea] bg-white p-8 shadow-[0_18px_40px_rgba(8,38,61,.08)]">
          <img src="/img/logo-mark.png" alt="" className="h-12 w-12 object-contain" />
          <p className="mt-4 text-xs font-bold uppercase tracking-[0.18em] text-aqua">Ingreso</p>
          <h2 className="mt-2 text-3xl font-bold text-navy">Portal de trabajadores</h2>
          <p className="mt-2 text-sm leading-6 text-[#5b717a]">Ingresa con tu RUT y la contraseña definida al crear la cuenta.</p>
          <label className="mt-6 grid gap-2 text-sm font-semibold text-sea">
            RUT
            <input className="rounded-xl border border-[#d7e3ea] bg-foam px-4 py-3 font-medium text-ink outline-none focus:border-aqua" type="text" inputMode="text" autoComplete="username" placeholder="12.345.678-9" value={rut} onChange={(e) => setRut(e.target.value.includes("@") ? e.target.value : sanitizeRutInput(e.target.value))} required />
          </label>
          <label className="mt-4 grid gap-2 text-sm font-semibold text-sea">
            Contraseña
            <span className="relative">
              <input className="w-full rounded-xl border border-[#d7e3ea] bg-foam px-4 py-3 pr-12 font-medium text-ink outline-none focus:border-aqua" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-sea" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {error && <p className="mt-4 rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button className="mt-6 w-full" disabled={sending}>
            {sending ? "Ingresando…" : "Ingresar"}
          </Button>
          <a href="/" className="mt-4 block text-center text-sm font-semibold text-sea">Volver al sitio público</a>
        </motion.form>
      </section>
    </div>
  );
}
