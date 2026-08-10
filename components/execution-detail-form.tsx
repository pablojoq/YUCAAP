"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { expectedFieldAmount } from "@/lib/domain/field-inputs";
import { executionDetailsSchema } from "@/lib/domain/schemas";
import type { ExecutionDetail } from "@/lib/domain/types";

const units = ["g", "kg", "ml", "cc", "L", "unidad"];

export function ExecutionDetailForm({ detail, lotAreaM2, lotPlants, canSeeFinancials }: {
  detail: ExecutionDetail; lotAreaM2: number; lotPlants: number; canSeeFinancials: boolean;
}) {
  const router = useRouter();
  const returnTo = `/lotes/${detail.lotId}/programa`;
  const initiallyWholeLot = detail.areaM2 === lotAreaM2 || (detail.areaM2 == null && detail.outcome === "completa");
  const initiallyAllPlants = detail.plantsTreated === lotPlants || (detail.plantsTreated == null && detail.outcome === "completa");
  const [form, setForm] = useState({
    outcome: detail.outcome,
    executionDate: detail.executionDate,
    estimatedDate: detail.estimatedDate,
    responsibleName: detail.responsibleName ?? "",
    areaM2: detail.areaM2?.toString() ?? (initiallyWholeLot ? String(lotAreaM2) : ""),
    plantsTreated: detail.plantsTreated?.toString() ?? (initiallyAllPlants ? String(lotPlants) : ""),
    hour: detail.hour ?? "",
    tankCount: detail.tankCount?.toString() ?? "",
    tankCapacityL: detail.tankCapacityL?.toString() ?? detail.activity.plannedSolutionVolumeL?.toString() ?? "",
    workers: detail.workers?.toString() ?? "",
    workMode: detail.workMode,
    workQuantity: detail.workQuantity?.toString() ?? "",
    laborUnitPrice: detail.laborUnitPrice?.toString() ?? "",
    method: detail.method ?? "",
    equipment: detail.equipment ?? "",
    weather: detail.weather ?? "",
    deviationReason: detail.deviationReason ?? "",
    note: detail.note ?? "",
  });
  const [areaMode, setAreaMode] = useState<"todo" | "parte">(initiallyWholeLot ? "todo" : "parte");
  const [plantMode, setPlantMode] = useState<"todas" | "parte">(initiallyAllPlants ? "todas" : "parte");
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

  function chooseArea(mode: "todo" | "parte") {
    setAreaMode(mode);
    setForm({ ...form, areaM2: mode === "todo" ? String(lotAreaM2) : detail.areaM2 === lotAreaM2 ? "" : form.areaM2 });
  }

  function choosePlants(mode: "todas" | "parte") {
    setPlantMode(mode);
    setForm({ ...form, plantsTreated: mode === "todas" ? String(lotPlants) : detail.plantsTreated === lotPlants ? "" : form.plantsTreated });
  }

  function selectOutcome(outcome: typeof form.outcome) {
    setForm({ ...form, outcome });
    if (outcome === "no_realizada") {
      setProducts((current) => current.map((product) => ({
        ...product, applied: false, reason: product.reason ?? "Actividad no realizada",
      })));
    }
  }

  function referenceAmount(product: ExecutionDetail["products"][number]) {
    if (product.plannedAmount == null) return null;
    return expectedFieldAmount({
      plannedAmount: product.plannedAmount,
      basis: product.basis,
      lotAreaM2,
      treatedAreaM2: optionalNumber(form.areaM2),
      lotPlants,
      treatedPlants: optionalNumber(form.plantsTreated),
      plannedSolutionVolumeL: detail.activity.plannedSolutionVolumeL,
      tankCount: optionalNumber(form.tankCount),
      tankCapacityL: optionalNumber(form.tankCapacityL),
    });
  }

  async function save() {
    setMessage("");
    const tankCount = detail.activity.mixingRelevant && form.outcome !== "no_realizada" ? optionalNumber(form.tankCount) : undefined;
    const tankCapacityL = detail.activity.mixingRelevant && form.outcome !== "no_realizada" ? optionalNumber(form.tankCapacityL) : undefined;
    const workMode = form.outcome === "no_realizada" ? "ninguno" : form.workMode;
    const input = executionDetailsSchema.safeParse({
      outcome: form.outcome,
      executionDate: form.executionDate,
      estimatedDate: form.estimatedDate,
      responsibleName: form.responsibleName || undefined,
      areaM2: form.outcome === "no_realizada" ? undefined : optionalNumber(form.areaM2),
      plantsTreated: detail.activity.populationRelevant && form.outcome !== "no_realizada" ? optionalNumber(form.plantsTreated) : undefined,
      hour: form.hour || undefined,
      solutionVolumeL: tankCount && tankCapacityL ? tankCount * tankCapacityL : undefined,
      tankCount,
      tankCapacityL,
      workers: workMode === "ninguno" ? undefined : optionalNumber(form.workers),
      workMode,
      workQuantity: ["hora", "jornada"].includes(workMode) ? optionalNumber(form.workQuantity) : undefined,
      laborUnitPrice: canSeeFinancials ? optionalNumber(form.laborUnitPrice) : undefined,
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
        ? "Registro completo. Cantidades y trabajo quedaron vinculados a la actividad."
        : "Cambios guardados. Aún faltan los datos indicados arriba.");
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
    : [form.estimatedDate ? "confirmar fecha" : null, !form.areaM2 ? "cobertura atendida" : null,
      detail.activity.populationRelevant && !form.plantsTreated ? "plantas atendidas" : null,
      detail.activity.mixingRelevant && (!form.tankCount || !form.tankCapacityL) ? "estañones y capacidad" : null,
      productDataMissing ? "cantidades realmente usadas" : null].filter(Boolean);

  return <div className="card execution-detail-card">
    <Link className="back-link" href={returnTo}>← Regresar al cronograma</Link>
    <div className="section-title detail-heading">
      <div><span className="eyebrow">{detail.activity.code} · registro existente</span><h1>{detail.activity.name}</h1></div>
      <span className={`pill ${complete ? "green" : "amber"}`}>{complete ? "Completo" : "Por completar"}</span>
    </div>
    <p className="subtitle">Registra lo que realmente ocurrió. Las recomendaciones se muestran solo como referencia.</p>

    {!complete && missing.length ? <div className="notice detail-missing"><strong>Falta por confirmar</strong><span>{missing.join(" · ")}</span></div> : null}

    <section className="detail-section">
      <div className="section-title"><div><span className="eyebrow">Paso 1</span><h2>¿Qué ocurrió?</h2></div></div>
      <div className="form-grid">
        <label>Resultado<select value={form.outcome} onChange={(event) => selectOutcome(event.target.value as typeof form.outcome)}><option value="completa">Se completó</option><option value="parcial">Se hizo una parte</option><option value="no_realizada">No se realizó</option></select></label>
        <label>Fecha<input type="date" value={form.executionDate} onChange={(event) => setForm({ ...form, executionDate: event.target.value })} /></label>
        <label className="checkbox-label"><input type="checkbox" checked={form.estimatedDate} onChange={(event) => setForm({ ...form, estimatedDate: event.target.checked })} />La fecha todavía es aproximada</label>
        <label>Persona responsable<input value={form.responsibleName} onChange={(event) => setForm({ ...form, responsibleName: event.target.value })} placeholder="Nombre de quien realizó la labor" /></label>
      </div>
    </section>

    {form.outcome !== "no_realizada" ? <>
      <section className="detail-section">
        <div className="section-title"><div><span className="eyebrow">Paso 2</span><h2>¿Qué parte se atendió?</h2></div></div>
        <div className="simple-choice"><button type="button" data-selected={areaMode === "todo"} onClick={() => chooseArea("todo")}>Todo el lote<br /><small>{lotAreaM2.toLocaleString("es-CR")} m²</small></button><button type="button" data-selected={areaMode === "parte"} onClick={() => chooseArea("parte")}>Solo una parte</button></div>
        {areaMode === "parte" ? <label className="simple-number">Área realmente atendida (m²)<input type="number" min="0.01" max={lotAreaM2} step="0.01" value={form.areaM2} onChange={(event) => setForm({ ...form, areaM2: event.target.value })} /></label> : null}

        {detail.activity.populationRelevant ? <div className="sub-question"><strong>Plantas atendidas</strong><div className="simple-choice"><button type="button" data-selected={plantMode === "todas"} onClick={() => choosePlants("todas")}>Todas<br /><small>{lotPlants.toLocaleString("es-CR")} plantas</small></button><button type="button" data-selected={plantMode === "parte"} onClick={() => choosePlants("parte")}>Otra cantidad</button></div>{plantMode === "parte" ? <label className="simple-number">Cantidad de plantas<input type="number" min="1" max={lotPlants} step="1" value={form.plantsTreated} onChange={(event) => setForm({ ...form, plantsTreated: event.target.value })} /></label> : null}</div> : null}
      </section>

      {detail.activity.mixingRelevant ? <section className="detail-section mix-section">
        <div className="section-title"><div><span className="eyebrow">Preparación de mezcla</span><h2>¿Cuántos estañones preparó?</h2></div></div>
        <p className="muted">La capacidad siempre se confirma; la app no supone que todos los estañones son iguales.</p>
        <div className="form-grid"><label>Cantidad de estañones<input type="number" min="0.1" step="0.1" value={form.tankCount} onChange={(event) => setForm({ ...form, tankCount: event.target.value })} /></label><label>Litros por estañón<input type="number" min="1" step="1" value={form.tankCapacityL} onChange={(event) => setForm({ ...form, tankCapacityL: event.target.value })} /></label></div>
        {form.tankCount && form.tankCapacityL ? <div className="calculated-line"><span>Mezcla total preparada</span><strong>{(Number(form.tankCount) * Number(form.tankCapacityL)).toLocaleString("es-CR")} L</strong></div> : null}
      </section> : null}

      <section className="detail-section">
        <div className="section-title"><div><span className="eyebrow">Paso 3</span><h2>¿Qué productos utilizó realmente?</h2></div><span className="pill gray">{products.length}</span></div>
        {!products.length ? <div className="empty-state">Esta actividad no requiere productos.</div> : <div className="product-entry-list">{products.map((product) => {
          const reference = referenceAmount(product);
          return <article className="product-entry actual-product" key={product.id}>
            <label className="product-check"><input type="checkbox" checked={product.applied} onChange={(event) => updateProduct(product.id, { applied: event.target.checked })} /><span><strong>{product.name}</strong><br /><span className="muted">{product.applied ? "Sí se utilizó" : "No se utilizó"}</span></span></label>
            {reference != null ? <div className="program-reference"><small>Referencia del programa para la cobertura indicada</small><strong>{reference.toLocaleString("es-CR")} {product.plannedUnit}</strong></div> : null}
            {product.applied ? <div className="form-grid compact-fields"><label>Cantidad realmente usada<input type="number" min="0" step="0.001" value={product.amount ?? ""} placeholder="No se completa automáticamente" onChange={(event) => updateProduct(product.id, { amount: event.target.value === "" ? undefined : Number(event.target.value) })} /></label><label>Unidad<select value={product.unit ?? product.plannedUnit ?? ""} onChange={(event) => updateProduct(product.id, { unit: event.target.value })}><option value="">Seleccionar…</option>{units.map((unit) => <option key={unit}>{unit}</option>)}</select></label></div>
              : <label>¿Por qué no se utilizó?<select value={product.reason ?? ""} onChange={(event) => updateProduct(product.id, { reason: event.target.value })}><option value="">Seleccionar…</option><option>Sustituido</option><option>No requerido</option><option>Sin existencia</option><option>Actividad no realizada</option><option>Otro</option></select></label>}
            {product.substitutionReason ? <label>Motivo de sustitución<input value={product.substitutionReason} onChange={(event) => updateProduct(product.id, { substitutionReason: event.target.value })} /></label> : null}
          </article>;
        })}</div>}
      </section>
    </> : null}

    {form.outcome !== "no_realizada" ? <section className="detail-section labor-section">
      <div className="section-title"><div><span className="eyebrow">Paso 4</span><h2>Trabajo utilizado</h2></div></div>
      <label>¿Cómo se llevó la mano de obra?<select value={form.workMode} onChange={(event) => setForm({ ...form, workMode: event.target.value as typeof form.workMode })}><option value="ninguno">No registrar mano de obra</option><option value="hora">Por horas</option><option value="jornada">Por jornadas</option><option value="fijo">Precio fijo por el trabajo</option></select></label>
      {form.workMode !== "ninguno" ? <div className="form-grid">
        <label>Personas<input type="number" min="1" step="1" value={form.workers} onChange={(event) => setForm({ ...form, workers: event.target.value })} /></label>
        {["hora", "jornada"].includes(form.workMode) ? <label>{form.workMode === "hora" ? "Horas por persona" : "Jornadas por persona"}<input type="number" min="0.1" step="0.1" value={form.workQuantity} onChange={(event) => setForm({ ...form, workQuantity: event.target.value })} /></label> : null}
        {canSeeFinancials ? <label>{form.workMode === "fijo" ? "Precio total (₡)" : `Tarifa por ${form.workMode} (₡)`}<input type="number" min="0" step="1" value={form.laborUnitPrice} onChange={(event) => setForm({ ...form, laborUnitPrice: event.target.value })} placeholder="Puede confirmarse después" /></label> : <div className="notice compact-notice">La tarifa la completa posteriormente el propietario.</div>}
      </div> : null}
    </section> : null}

    <details className="detail-section optional-details">
      <summary>Agregar método, equipo, clima u observaciones</summary>
      <div className="form-grid"><label>Método<input value={form.method} onChange={(event) => setForm({ ...form, method: event.target.value })} placeholder="Manual, bomba, voleo…" /></label><label>Equipo<input value={form.equipment} onChange={(event) => setForm({ ...form, equipment: event.target.value })} /></label><label>Clima<input value={form.weather} onChange={(event) => setForm({ ...form, weather: event.target.value })} /></label><label>Hora<input type="time" value={form.hour} onChange={(event) => setForm({ ...form, hour: event.target.value })} /></label><label>Motivo de desviación<textarea value={form.deviationReason} onChange={(event) => setForm({ ...form, deviationReason: event.target.value })} /></label><label>Observaciones<textarea value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></label></div>
    </details>

    {message ? <div className="notice" role="status">{message}</div> : null}
    <div className="save-bar"><button type="button" disabled={saving} onClick={save}>{saving ? "Guardando…" : "Guardar registro"}</button><Link className="button ghost" href={returnTo}>Regresar al cronograma</Link>{form.outcome !== "completa" ? <Link className="button ghost" href={`/lotes/${detail.lotId}/ejecucion/rapido?actividad=${detail.activity.id}&returnTo=${encodeURIComponent(returnTo)}`}>Registrar otra ejecución</Link> : null}</div>
  </div>;
}
