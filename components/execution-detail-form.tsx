"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { executionDetailsSchema } from "@/lib/domain/schemas";
import type { ExecutionDetail } from "@/lib/domain/types";

const units = ["g", "kg", "ml", "cc", "L", "unidad"];

export function ExecutionDetailForm({ detail, lotAreaM2 }: { detail: ExecutionDetail; lotAreaM2: number }) {
  const router = useRouter();
  const returnTo = `/lotes/${detail.lotId}/programa`;
  const [form, setForm] = useState({
    outcome: detail.outcome,
    executionDate: detail.executionDate,
    estimatedDate: detail.estimatedDate,
    responsibleName: detail.responsibleName ?? "",
    areaM2: detail.areaM2?.toString() ?? "",
    hour: detail.hour ?? "",
    solutionVolumeL: detail.solutionVolumeL?.toString() ?? "",
    method: detail.method ?? "",
    equipment: detail.equipment ?? "",
    weather: detail.weather ?? "",
    deviationReason: detail.deviationReason ?? "",
    note: detail.note ?? "",
  });
  const [products, setProducts] = useState(detail.products);
  const [complete, setComplete] = useState(detail.complete);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  function optionalNumber(value: string) {
    return value === "" ? undefined : Number(value);
  }

  function updateProduct(id: string, patch: Partial<ExecutionDetail["products"][number]>) {
    setProducts((current) => current.map((product) => product.id === id ? { ...product, ...patch } : product));
  }

  function selectOutcome(outcome: typeof form.outcome) {
    setForm({ ...form, outcome });
    if (outcome === "no_realizada") {
      setProducts((current) => current.map((product) => ({
        ...product, applied: false, reason: product.reason ?? "Actividad no realizada",
      })));
    }
  }

  async function save() {
    setMessage("");
    const input = executionDetailsSchema.safeParse({
      outcome: form.outcome,
      executionDate: form.executionDate,
      estimatedDate: form.estimatedDate,
      responsibleName: form.responsibleName || undefined,
      areaM2: optionalNumber(form.areaM2),
      hour: form.hour || undefined,
      solutionVolumeL: optionalNumber(form.solutionVolumeL),
      method: form.method || undefined,
      equipment: form.equipment || undefined,
      weather: form.weather || undefined,
      deviationReason: form.deviationReason || undefined,
      note: form.note || undefined,
      products: products.map((product) => ({
        id: product.id, applied: product.applied, amount: product.applied ? product.amount : undefined,
        unit: product.applied ? product.unit : undefined, reason: product.applied ? undefined : product.reason,
        substitutionReason: product.substitutionReason,
      })),
    });
    if (!input.success) {
      setMessage(input.error.issues[0]?.message ?? "Revisa los datos del registro.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/executions/${detail.id}`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(input.data),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(result.error ?? "No se pudo actualizar el registro.");
        return;
      }
      setComplete(Boolean(result.complete));
      setMessage(result.complete
        ? "Registro completo. Los pendientes relacionados quedaron resueltos."
        : "Cambios guardados. Aún faltan los campos esenciales indicados arriba.");
      router.refresh();
    } catch {
      setMessage("No se pudo guardar. Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  const productDataMissing = products.some((product) => product.applied
    ? product.amount == null || !product.unit
    : !product.reason);
  const missing = form.outcome === "no_realizada"
    ? [form.estimatedDate ? "confirmar fecha" : null, !form.note && !form.deviationReason ? "motivo o nota" : null].filter(Boolean)
    : [form.estimatedDate ? "confirmar fecha" : null, !form.areaM2 ? "área trabajada" : null, !form.method ? "método" : null,
      productDataMissing ? "datos de productos" : null].filter(Boolean);

  return <div className="card execution-detail-card">
    <Link className="back-link" href={returnTo}>← Regresar al cronograma</Link>
    <div className="section-title detail-heading">
      <div><span className="eyebrow">{detail.activity.code} · registro existente</span><h1>{detail.activity.name}</h1></div>
      <span className={`pill ${complete ? "green" : "amber"}`}>{complete ? "Completo" : "Por completar"}</span>
    </div>
    <p className="subtitle">Completa la información real sin crear otra ejecución de la misma labor.</p>

    {!complete && missing.length ? <div className="notice detail-missing"><strong>Falta para marcarlo completo</strong><span>{missing.join(" · ")}</span></div> : null}

    <section className="detail-section">
      <div className="section-title"><div><span className="eyebrow">Datos esenciales</span><h2>Qué ocurrió</h2></div></div>
      <div className="form-grid">
        <label>Resultado<select value={form.outcome} onChange={(event) => selectOutcome(event.target.value as typeof form.outcome)}><option value="completa">Completa</option><option value="parcial">Parcial</option><option value="no_realizada">No realizada</option></select></label>
        <label>Fecha de ejecución<input type="date" value={form.executionDate} onChange={(event) => setForm({ ...form, executionDate: event.target.value })} /></label>
        <label className="checkbox-label"><input type="checkbox" checked={form.estimatedDate} onChange={(event) => setForm({ ...form, estimatedDate: event.target.checked })} />Fecha todavía estimada</label>
        <label>Responsable en campo<input value={form.responsibleName} onChange={(event) => setForm({ ...form, responsibleName: event.target.value })} placeholder="Nombre de quien realizó la labor" /></label>
        <label>Área trabajada (m²)<input type="number" min="0.01" max={lotAreaM2} step="0.01" value={form.areaM2} onChange={(event) => setForm({ ...form, areaM2: event.target.value })} placeholder={`Máximo ${lotAreaM2}`} /></label>
        <label>Hora<input type="time" value={form.hour} onChange={(event) => setForm({ ...form, hour: event.target.value })} /></label>
      </div>
    </section>

    {form.outcome !== "no_realizada" ? <section className="detail-section">
      <div className="section-title"><div><span className="eyebrow">Aplicación</span><h2>Método y condiciones</h2></div></div>
      <div className="form-grid">
        <label>Método<input value={form.method} onChange={(event) => setForm({ ...form, method: event.target.value })} placeholder="Manual, bomba de espalda, voleo…" /></label>
        <label>Equipo<input value={form.equipment} onChange={(event) => setForm({ ...form, equipment: event.target.value })} placeholder="Equipo utilizado" /></label>
        <label>Volumen de solución (L)<input type="number" min="0" step="0.01" value={form.solutionVolumeL} onChange={(event) => setForm({ ...form, solutionVolumeL: event.target.value })} /></label>
        <label>Clima<input value={form.weather} onChange={(event) => setForm({ ...form, weather: event.target.value })} placeholder="Seco, nublado, lluvia reciente…" /></label>
      </div>
    </section> : null}

    {products.length ? <section className="detail-section">
      <div className="section-title"><div><span className="eyebrow">Aplicación real</span><h2>Productos</h2></div><span className="pill gray">{products.length}</span></div>
      <div className="product-entry-list">{products.map((product) => <article className="product-entry" key={product.id}>
        <label className="product-check"><input type="checkbox" checked={product.applied} onChange={(event) => updateProduct(product.id, { applied: event.target.checked })} /><span><strong>{product.name}</strong><br /><span className="muted">{product.applied ? "Aplicado" : "No aplicado"}</span></span></label>
        {product.applied ? <div className="form-grid compact-fields"><label>Cantidad real<input type="number" min="0" step="0.001" value={product.amount ?? ""} onChange={(event) => updateProduct(product.id, { amount: event.target.value === "" ? undefined : Number(event.target.value) })} /></label><label>Unidad<select value={product.unit ?? ""} onChange={(event) => updateProduct(product.id, { unit: event.target.value })}><option value="">Seleccionar…</option>{units.map((unit) => <option key={unit}>{unit}</option>)}</select></label></div>
          : <label>Motivo de no aplicación<input value={product.reason ?? ""} onChange={(event) => updateProduct(product.id, { reason: event.target.value })} placeholder="Sustituido, no requerido, sin existencia…" /></label>}
        {product.substitutionReason ? <label>Motivo de sustitución<input value={product.substitutionReason} onChange={(event) => updateProduct(product.id, { substitutionReason: event.target.value })} /></label> : null}
      </article>)}</div>
    </section> : null}

    <section className="detail-section">
      <div className="section-title"><div><span className="eyebrow">Trazabilidad</span><h2>Desviaciones y observaciones</h2></div></div>
      <div className="form-grid">
        <label>Motivo de desviación<textarea value={form.deviationReason} onChange={(event) => setForm({ ...form, deviationReason: event.target.value })} placeholder="Explique cambios de fecha, cantidad, método o resultado" /></label>
        <label>Observaciones<textarea value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Notas adicionales de campo" /></label>
      </div>
    </section>

    {message ? <div className="notice" role="status">{message}</div> : null}
    <div className="save-bar"><button type="button" disabled={saving} onClick={save}>{saving ? "Guardando…" : "Guardar detalles"}</button><Link className="button ghost" href={returnTo}>Regresar al cronograma</Link>{form.outcome !== "completa" ? <Link className="button ghost" href={`/lotes/${detail.lotId}/ejecucion/rapido?actividad=${detail.activity.id}&returnTo=${encodeURIComponent(returnTo)}`}>Registrar otra ejecución</Link> : null}</div>
  </div>;
}
