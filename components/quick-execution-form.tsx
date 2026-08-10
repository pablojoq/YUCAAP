"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { quickExecutionSchema, type QuickExecutionInput } from "@/lib/domain/schemas";
import { agriculturalToday } from "@/lib/domain/schedule";
import { queueExecution } from "@/lib/offline-queue";
import type { QuickProduct, QuickProductOption } from "@/lib/data";

type Outcome = QuickExecutionInput["outcome"];
const units = ["g", "kg", "ml", "cc", "L"] as const;

export function QuickExecutionForm({
  activityId, activityName, initialProducts, productOptions, lotLabel, returnTo, lotId, activityOptions,
}: {
  activityId: string;
  activityName: string;
  initialProducts: QuickProduct[];
  productOptions: QuickProductOption[];
  lotLabel: string;
  returnTo: string;
  lotId: string;
  activityOptions: { id: string; code: string; name: string }[];
}) {
  const router = useRouter();
  const startedAt = useMemo(() => Date.now(), []);
  const [outcome, setOutcome] = useState<Outcome>("completa");
  const [date, setDate] = useState(agriculturalToday().toISOString().slice(0, 10));
  const [estimated, setEstimated] = useState(false);
  const [note, setNote] = useState("");
  const [products, setProducts] = useState(initialProducts);
  const [catalogProductId, setCatalogProductId] = useState("");
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newIngredient, setNewIngredient] = useState("");
  const [newUnit, setNewUnit] = useState<(typeof units)[number]>("cc");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  function updateProduct(key: string, patch: Partial<QuickProduct>) {
    setProducts((current) => current.map((product) => product.key === key ? { ...product, ...patch } : product));
  }

  function addCatalogProduct() {
    const option = productOptions.find((product) => product.id === catalogProductId);
    if (!option || products.some((product) => product.productId === option.id)) return;
    setProducts((current) => [...current, {
      key: `catalog-${option.id}`, productId: option.id, name: option.name, amount: "Fuera de receta",
      applied: true, unit: option.defaultUnit, substitutionReason: "Producto agregado durante el registro",
    }]);
    setCatalogProductId("");
  }

  function addNewProduct() {
    if (newName.trim().length < 2 || newCategory.trim().length < 2) {
      setMessage("Escribe el nombre y la categoría del producto nuevo.");
      return;
    }
    const draft = { name: newName.trim(), category: newCategory.trim(), ingredient: newIngredient.trim() || undefined, applicationUnit: newUnit };
    setProducts((current) => [...current, {
      key: `new-${crypto.randomUUID()}`, name: draft.name, amount: "Producto nuevo · ficha pendiente",
      applied: true, unit: newUnit, newProduct: draft, substitutionReason: "Producto nuevo agregado durante el registro",
    }]);
    setNewName(""); setNewCategory(""); setNewIngredient(""); setShowNewProduct(false); setMessage("");
  }

  function selectOutcome(value: Outcome) {
    setOutcome(value);
    if (value === "no_realizada") {
      setProducts((current) => current.map((product) => ({ ...product, applied: false, reason: "Actividad no realizada" })));
    }
  }

  async function submit() {
    setSaving(true);
    setMessage("");
    const parsed = quickExecutionSchema.safeParse({
      clientId: crypto.randomUUID(), plannedActivityId: activityId, outcome, executionDate: date,
      estimatedDate: estimated, note: note || undefined,
      durationSeconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
      products: products.map((product) => ({
        plannedProductId: product.plannedProductId,
        productId: product.productId,
        newProduct: product.newProduct,
        applied: product.applied,
        actualAmount: product.applied ? product.actualAmount : undefined,
        unit: product.applied ? product.unit : undefined,
        reason: product.applied ? undefined : product.reason ?? (product.state === "descontinuado" ? "Producto histórico; sustitución por confirmar" : "Sin existencia"),
        substitutionReason: product.substitutionReason,
      })),
    });

    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? "Revisa el registro.");
      setSaving(false);
      return;
    }

    try {
      if (!navigator.onLine) throw new Error("offline");
      const response = await fetch("/api/executions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed.data) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar el registro.");
      setMessage("Primer paso guardado. Ahora completa cobertura, mezcla y trabajo.");
      setTimeout(() => router.push(`/lotes/${lotId}/ejecuciones/${result.id}?returnTo=${encodeURIComponent(returnTo)}`), 500);
    } catch (error) {
      if (!navigator.onLine || (error instanceof Error && error.message === "offline")) {
        await queueExecution(parsed.data);
        setMessage("Sin conexión: el registro quedó seguro y pendiente de enviar.");
      } else {
        setMessage(error instanceof Error ? error.message : "No se pudo guardar el registro.");
      }
    } finally {
      setSaving(false);
    }
  }

  return <div className="card quick-card">
    <Link className="back-link" href={returnTo}>← Regresar sin guardar</Link>
    <span className="eyebrow">Registro rápido · nivel 1</span>
    <h2 style={{ marginTop: ".35rem" }}>{activityName}</h2>
    <p className="muted">{lotLabel} · la recomendación sirve como referencia; escribe la cantidad que realmente se utilizó.</p>

    <label style={{ marginTop: "1.2rem" }}>Actividad del lote
      <select value={activityId} onChange={(event) => router.push(`/lotes/${lotId}/ejecucion/rapido?actividad=${event.target.value}&returnTo=${encodeURIComponent(returnTo)}`)}>
        {activityOptions.map((activity) => <option value={activity.id} key={activity.id}>{activity.code} · {activity.name}</option>)}
      </select>
    </label>

    <h3 style={{ marginTop: "1.4rem" }}>¿Qué pasó?</h3>
    <div className="outcomes">{([ ["completa", "✓", "Completa"], ["parcial", "◐", "Parcial"], ["no_realizada", "×", "No se hizo"] ] as const).map(([value, icon, label]) =>
      <button type="button" className="outcome" data-selected={outcome === value} onClick={() => selectOutcome(value)} key={value}><span className="symbol">{icon}</span><span>{label}</span></button>
    )}</div>

    <div className="form-grid">
      <label>Fecha de ejecución<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      <label className="checkbox-label"><input type="checkbox" checked={estimated} onChange={(event) => setEstimated(event.target.checked)} />Fecha estimada</label>
    </div>

    <div className="section-title product-heading"><div><span className="eyebrow">Aplicación real</span><h3>Productos utilizados</h3></div><span className="pill gray">{products.length} líneas</span></div>
    <div className="product-entry-list">
      {!products.length ? <div className="empty-state">Esta actividad no tiene productos. Puedes escoger uno del catálogo o crear uno nuevo.</div> : null}
      {products.map((product) => <article className="product-entry" key={product.key}>
        <div className="product-entry-head">
          <label className="product-check"><input type="checkbox" checked={product.applied} onChange={(event) => updateProduct(product.key, { applied: event.target.checked })} /><span><strong>{product.name}</strong><br /><span className={product.state === "descontinuado" ? "danger-text" : "muted"}>{product.amount}{product.plannedProductId ? " · previsto" : " · adicional"}</span></span></label>
          {!product.plannedProductId ? <button type="button" className="button ghost compact-button" onClick={() => setProducts((current) => current.filter((item) => item.key !== product.key))}>Quitar</button> : null}
        </div>
        {product.applied ? <div className="form-grid compact-fields">
          <label>Cantidad realmente usada<input type="number" min="0" step="0.001" value={product.actualAmount ?? ""} placeholder="No se completa automáticamente" onChange={(event) => updateProduct(product.key, { actualAmount: event.target.value === "" ? undefined : Number(event.target.value) })} /></label>
          <label>Unidad<select value={product.unit ?? "g"} onChange={(event) => updateProduct(product.key, { unit: event.target.value })}>{units.map((unit) => <option key={unit}>{unit}</option>)}</select></label>
          {!product.plannedProductId ? <label className="full-field">Motivo del cambio<input value={product.substitutionReason ?? ""} onChange={(event) => updateProduct(product.key, { substitutionReason: event.target.value })} placeholder="Producto adicional o sustitución" /></label> : null}
        </div> : <label className="omission-reason">Motivo de no aplicación<select value={product.reason ?? "Sin existencia"} onChange={(event) => updateProduct(product.key, { reason: event.target.value })}><option>Actividad no realizada</option><option>Sin existencia</option><option>Sustituido</option><option>No requerido</option><option>Otro</option></select></label>}
      </article>)}
    </div>

    <section className="add-product-panel">
      <h3>Agregar un producto diferente</h3>
      <div className="catalog-picker"><select value={catalogProductId} onChange={(event) => setCatalogProductId(event.target.value)}><option value="">Escoger del catálogo…</option>{productOptions.filter((option) => !products.some((product) => product.productId === option.id)).map((option) => <option value={option.id} key={option.id}>{option.name} · {option.category}</option>)}</select><button type="button" disabled={!catalogProductId} onClick={addCatalogProduct}>Agregar</button></div>
      <button type="button" className="button ghost" onClick={() => setShowNewProduct((value) => !value)}>{showNewProduct ? "Cancelar producto nuevo" : "+ Crear producto nuevo"}</button>
      {showNewProduct ? <div className="new-product-fields"><div className="form-grid"><label>Nombre comercial<input value={newName} onChange={(event) => setNewName(event.target.value)} /></label><label>Categoría<input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} placeholder="Fertilizante, fungicida…" /></label><label>Ingrediente activo<input value={newIngredient} onChange={(event) => setNewIngredient(event.target.value)} placeholder="Opcional / por confirmar" /></label><label>Unidad de aplicación<select value={newUnit} onChange={(event) => setNewUnit(event.target.value as (typeof units)[number])}>{units.map((unit) => <option key={unit}>{unit}</option>)}</select></label></div><button type="button" onClick={addNewProduct}>Añadir al registro</button></div> : null}
    </section>

    <label style={{ marginTop: "1rem" }}>Nota opcional<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Observación breve de campo" /></label>
    <div className="notice" style={{ marginTop: "1rem" }}>Los productos nuevos se guardan en el catálogo y generan un pendiente para completar su ficha técnica.</div>
    {message && <div className="toast" role="status" style={{ marginTop: "1rem" }}>{message}</div>}
    <div className="save-bar"><button type="button" onClick={submit} disabled={saving}>{saving ? "Guardando…" : "Guardar ahora"}</button><Link className="button ghost" href={returnTo}>Cancelar y regresar</Link><small className="muted">La duración se mide automáticamente para la meta de ≤90 segundos.</small></div>
  </div>;
}
