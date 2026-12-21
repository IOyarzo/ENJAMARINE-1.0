import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { api } from "../api";

export function ContractDetailPage() {
  const { id } = useParams();
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ employee: number }>(`/api/contracts/${id}/`)
      .then((contract) => setEmployeeId(contract.employee))
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo abrir el contrato."));
  }, [id]);

  if (error) return <p className="text-red-700">{error}</p>;
  if (!employeeId) return <p className="text-[#5b717a]">Abriendo ficha del trabajador…</p>;
  return <Navigate to={`/personal/${employeeId}?tab=contratos`} replace />;
}
