import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";

export function ActivatePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") || "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("Falta el enlace de invitación.");
      return;
    }
    api<{ email: string; username?: string }>(`/api/auth/invite/?token=${encodeURIComponent(token)}`)
      .then((data) => {
        setEmail(data.username || data.email);
        setReady(true);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "El enlace no es válido."));
  }, [token]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setSending(true);
    setError("");
    try {
      await api("/api/auth/activate/", { method: "POST", body: JSON.stringify({ token, password }) });
      navigate("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo activar la cuenta.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[#f4f7f8] p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-3xl border border-[#d7e3ea] bg-white p-8 shadow-[0_18px_40px_rgba(8,38,61,.08)]">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Activación</p>
        <h1 className="mt-2 text-3xl font-bold text-navy">Activa tu cuenta</h1>
        <p className="mt-2 text-sm text-[#5b717a]">{email ? `Tu usuario institucional es ${email}. Define tu contraseña personal para usar el portal.` : "Valida el enlace de invitación para continuar."}</p>
        {ready && (
          <>
            <label className="mt-6 grid gap-2 text-sm font-semibold text-sea">
              Contraseña
              <input className="rounded-xl border border-[#d7e3ea] bg-foam px-4 py-3 font-medium text-ink outline-none focus:border-aqua" type="password" minLength={10} value={password} onChange={(event) => setPassword(event.target.value)} required />
            </label>
            <label className="mt-4 grid gap-2 text-sm font-semibold text-sea">
              Confirmar contraseña
              <input className="rounded-xl border border-[#d7e3ea] bg-foam px-4 py-3 font-medium text-ink outline-none focus:border-aqua" type="password" minLength={10} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
            </label>
          </>
        )}
        {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
        {ready && (
          <button className="mt-6 w-full rounded-full bg-navy px-4 py-3 font-bold text-white" disabled={sending}>
            {sending ? "Activando…" : "Activar e ingresar"}
          </button>
        )}
        <Link to="/login" className="mt-4 block text-center text-sm font-semibold text-sea">Ir al inicio de sesión</Link>
      </form>
    </div>
  );
}
