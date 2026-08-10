"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CostExecutionOption, CostSummary } from "@/lib/data";
import { costMutationSchema } from "@/lib/domain/schemas";

const categories = {
  producto: "Producto o insumo",
  mano_obra: "Mano de obra",
  maquinaria: "Maquinaria",
  transporte: "Transporte",
  analisis: "Análisis",
  servicio: "Servicio",
  otro: "Otro",
} as const;

type Category = keyof typeof categories;
type CostState = "real" | "estimado" | "por_confirmar";
type FormState = {
  id?: string; description: string; category: Category; amount: string; state: CostState;
  expenseDate: string; executionId: string; note: string;
};

const crc = (value: number) => new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(value);

function formForCost(cost: CostSummary["rows"][number]): FormState {
  return {
    id: cost.id, description: cost.description, category: cost.category as Category,
    amount: cost.state === "por_confirmar" && cost.amount === 0 ? "" : String(cost.amount), state: cost.state,
    expenseDate: cost.date, executionId: cost.executionId ?? "", note: cost.note ?? "",
  };
}

export function CostLedger({ lotId, costs, executions, today, initialEditId }: {
  lotId: string; costs: CostSummary; executions: CostExecutionOption[]; today: string; initialEditId?: string;
}) {
  const router = useRouter();
  const initialCost = costs.rows.find((cost) => cost.id === initialEditId);
  const [form, setForm] = useState<FormState | null>(initialCost ? formForCost(initialCost) : null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  function newCost() {
    setForm({ description: "", category: "producto", amount: "", state: "real", expenseDate: today, executionId: "", note: "" });
    setMessage("");
  }

  function edit(cost: CostSummary["rows"][number]) {
    setForm(formForCost(cost));
    setMessage("");
  }

  async function save() {
    if (!form) return;
    const input = costMutationSchema.safeParse({
      id: form.id, lotId, description: form.description, category: form.category,
      amount: form.amount === "" ? undefined : Number(form.amount), state: form.state,
      expenseDate: form.expenseDate, executionId: form.executionId || undefined, note: form.note || undefined,
    });
    if (!input.success) {
      setMessage(input.error.issues[0]?.message ?? "Revisa el gasto.");
      return;
    }
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/costs", {
        method: form.id ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input.data),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(result.error ?? "No se pudo guardar el gasto.");
        return;
      }
      setForm(null);
      setMessage(input.data.state === "por_confirmar"
        ? "Gasto guardado. Se creó un pendiente para confirmar el monto."
        : "Gasto guardado correctamente.");
      router.refresh();
    } catch {
      setMessage("No se pudo guardar. Revisa la conexión e inténtalo nuevamente.");
    } finally {
      setSaving(false);
    }
  }

  async function archive(cost: CostSummary["rows"][number]) {
    if (!window.confirm(`¿Retirar el gasto “${cost.description}”? Dejará de sumar, pero su cambio quedará auditado.`)) return;
    setSaving(true); setMessage("");
    try {
      const response = await fetch(`/api/costs?id=${encodeURIComponent(cost.id)}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(result.error ?? "No se pudo retirar el gasto.");
        return;
      }
      if (form?.id === cost.id) setForm(null);
      setMessage("Gasto retirado. Ya no forma parte de los totales del lote.");
      router.refresh();
    } catch {
      setMessage("No se pudo retirar el gasto. Revisa la conexión.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="page-head compact-head"><div><span className="eyebrow">Solo propietario</span><h2>Costos del lote</h2><p className="subtitle">Los montos estimados y por confirmar no se mezclan con el total real.</p></div><button type="button" onClick={newCost}>+ Nuevo gasto</button></div>

    {message ? <div className="notice" role="status">{message}</div> : null}

    {form ? <section className="card cost-editor">
      <div className="section-title"><div><span className="eyebrow">{form.id ? "Corregir movimiento" : "Nuevo movimiento"}</span><h2>{form.id ? form.description : "Registrar gasto"}</h2></div><button className="button ghost" type="button" onClick={() => setForm(null)}>Cerrar</button></div>
      <div className="form-grid">
        <label>Descripción<input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Ej. fertilizante para aplicación 1" /></label>
        <label>Categoría<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as Category })}>{Object.entries(categories).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label>Estado del monto<select value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value as CostState })}><option value="real">Real / confirmado</option><option value="estimado">Estimado</option><option value="por_confirmar">Por confirmar</option></select></label>
        <label>Monto (₡)<input type="number" min="0" step="1" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} placeholder={form.state === "por_confirmar" ? "Puede dejarse vacío" : "Monto en colones"} /></label>
        <label>Fecha del gasto<input type="date" value={form.expenseDate} onChange={(event) => setForm({ ...form, expenseDate: event.target.value })} /></label>
        <label>Actividad relacionada<select value={form.executionId} onChange={(event) => setForm({ ...form, executionId: event.target.value })}><option value="">Gasto general del lote</option>{executions.map((execution) => <option value={execution.id} key={execution.id}>{execution.label}</option>)}</select></label>
        <label className="full-field">Nota {form.state === "estimado" ? "(obligatoria)" : "(opcional)"}<textarea value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder={form.state === "estimado" ? "Explique la cotización o cálculo utilizado" : "Proveedor, número de comprobante u observación"} /></label>
      </div>
      <div className="form-actions"><button className="button ghost" type="button" onClick={() => setForm(null)}>Cancelar</button><button type="button" disabled={saving} onClick={save}>{saving ? "Guardando…" : "Guardar gasto"}</button></div>
    </section> : null}

    <div className="grid metrics">
      <article className="card metric good"><small>Confirmado</small><div className="value">{crc(costs.confirmed)}</div></article>
      <article className="card metric warn"><small>Estimado</small><div className="value">{crc(costs.estimated)}</div></article>
      <article className="card metric danger"><small>Por confirmar</small><div className="value">{costs.unconfirmedCount}</div><small>ítems sin monto final</small></article>
      <article className="card metric"><small>Costo por planta</small><div className="value">{crc(costs.perPlant)}</div><small>Solo gastos confirmados</small></article>
    </div>

    <section className="card section">
      <div className="section-title"><h2>Movimientos del lote</h2><span className="pill gray">{costs.rows.length} registros</span></div>
      {costs.rows.length ? <div className="table-wrap"><table><thead><tr><th>Fecha</th><th>Descripción</th><th>Categoría</th><th>Monto</th><th>Estado</th><th></th></tr></thead><tbody>{costs.rows.map((cost) => <tr key={cost.id}>
        <td>{cost.date}</td><td><strong>{cost.description}</strong>{cost.activity ? <><br /><small className="muted">{cost.activity}</small></> : null}{cost.quantity != null ? <><br /><small className="muted">{cost.quantity.toLocaleString("es-CR")} {cost.unit}{cost.origin === "ejecucion" ? " · desde el registro de campo" : ""}</small></> : null}</td><td>{categories[cost.category as Category] ?? cost.category}</td>
        <td>{cost.state === "por_confirmar" && cost.amount === 0 ? "Por confirmar" : crc(cost.amount)}</td><td><span className={`pill ${cost.state === "real" ? "green" : "amber"}`}>{cost.state.replace("_", " ")}</span></td>
        <td><div className="table-actions"><button className="button ghost compact-button" type="button" disabled={saving} onClick={() => edit(cost)}>Editar</button><button className="button ghost compact-button danger-action" type="button" disabled={saving} onClick={() => archive(cost)}>Retirar</button></div></td>
      </tr>)}</tbody></table></div> : <div className="empty-state">Todavía no hay costos registrados para este lote.</div>}
    </section>
  </>;
}
