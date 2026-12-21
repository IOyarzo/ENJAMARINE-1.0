import { useEffect, useState } from "react";
import { apiList } from "../api";

type Log = { id: number; user_email: string; action: string; module: string; summary: string; created_at: string };

export function AuditPage({ embedded = false }: { embedded?: boolean }) {
  const [rows, setRows] = useState<Log[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    apiList<Log>("/api/audit-logs/")
      .then(setRows)
      .catch((err) => setError(err instanceof Error ? err.message : "Sin acceso a auditoría."));
  }, []);

  return (
    <div className="grid gap-5">
      {!embedded && (
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-aqua">Administración</p>
          <h1 className="mt-1 text-3xl font-bold text-navy">Auditoría</h1>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto rounded-3xl border border-[#d7e3ea] bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-foam text-sea">
            <tr>
              <th className="px-4 py-3">Fecha</th>
              <th className="px-4 py-3">Usuario</th>
              <th className="px-4 py-3">Módulo</th>
              <th className="px-4 py-3">Acción</th>
              <th className="px-4 py-3">Detalle</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td className="px-4 py-8 text-[#5b717a]" colSpan={5}>No hay movimientos de auditoría.</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id} className="border-t border-[#eef3f6] hover:bg-foam">
                <td className="px-4 py-3">{row.created_at}</td>
                <td className="px-4 py-3">{row.user_email || "—"}</td>
                <td className="px-4 py-3">{row.module}</td>
                <td className="px-4 py-3">{row.action}</td>
                <td className="px-4 py-3">{row.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
