import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, apiList } from "../api";
import { Button } from "../components/ui/button";

type Option = { id: number; code?: string; name?: string; full_name?: string };

export function DeliveryFlowPage() {
  const [products, setProducts] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [employees, setEmployees] = useState<Option[]>([]);
  const [pontoons, setPontoons] = useState<Option[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      apiList<Option>("/api/products/"),
      apiList<Option>("/api/warehouses/"),
      apiList<Option>("/api/logbooks/workers/").catch(() => apiList<Option>("/api/employees/")),
      apiList<Option>("/api/pontoons/"),
    ])
      .then(([productRows, warehouseRows, employeeRows, pontoonRows]) => {
        setProducts(productRows);
        setWarehouses(warehouseRows);
        setEmployees(employeeRows);
        setPontoons(pontoonRows);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudieron cargar los datos de la entrega."));
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const created = await api<{ code: string }>("/api/deliveries/guided/", {
        method: "POST",
        body: JSON.stringify({
          product: Number(form.get("product")),
          quantity: form.get("quantity"),
          warehouse: Number(form.get("warehouse")),
          requester: Number(form.get("requester")),
          pontoon: Number(form.get("pontoon")),
          delivered_by: form.get("delivered_by") || null,
          notes: String(form.get("notes") || ""),
        }),
      });
      const message = `Entrega ${created.code} despachada. Cuando el pontón confirme la recepción, el inventario se actualizará automáticamente.`;
      setSuccess(message);
      toast.success(message);
      event.currentTarget.reset();
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo registrar la entrega.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-3xl border border-[#d7e3ea] bg-white p-5 shadow-sm md:grid-cols-2">
      <p className="text-sm text-[#5b717a] md:col-span-2">Completa el flujo en este orden: producto, cantidad, solicitante, destino y despacho. Los datos ya registrados se eligen desde listas.</p>
      {(products.length === 0 || warehouses.length === 0) && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 md:col-span-2">
          Antes de despachar, registra al menos un producto en Productos y una bodega en Bodegas. Esos datos se reutilizan aquí y no se vuelven a escribir.
        </p>
      )}
      {success && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 md:col-span-2">{success}</p>}
      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700 md:col-span-2">{error}</p>}
      <label className="grid gap-1 text-sm font-semibold text-sea">1. Producto o material *
        <select name="product" required className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
          <option value="">Seleccionar</option>
          {products.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold text-sea">2. Cantidad *
        <input name="quantity" type="number" min="0.01" step="0.01" required className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
      </label>
      <label className="grid gap-1 text-sm font-semibold text-sea">Bodega de origen *
        <select name="warehouse" required className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
          <option value="">Seleccionar</option>
          {warehouses.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold text-sea">3. Trabajador solicitante *
        <select name="requester" required className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
          <option value="">Seleccionar</option>
          {employees.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.full_name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold text-sea">4. Centro o pontón de destino *
        <select name="pontoon" required className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
          <option value="">Seleccionar</option>
          {pontoons.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold text-sea">Entregado por
        <select name="delivered_by" className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink">
          <option value="">Seleccionar</option>
          {employees.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.full_name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold text-sea md:col-span-2">Observaciones
        <textarea name="notes" rows={2} className="rounded-xl border border-[#d7e3ea] px-3 py-2 font-medium text-ink" />
      </label>
      <div className="md:col-span-2">
        <Button disabled={saving}>{saving ? "Registrando…" : "5. Confirmar y despachar entrega"}</Button>
      </div>
    </form>
  );
}
