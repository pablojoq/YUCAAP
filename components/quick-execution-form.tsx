"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { quickExecutionSchema, type QuickExecutionInput } from "@/lib/domain/schemas";
import { agriculturalToday } from "@/lib/domain/schedule";
import { queueExecution } from "@/lib/offline-queue";
import type { QuickProduct } from "@/lib/data";

type Outcome = QuickExecutionInput["outcome"];

export function QuickExecutionForm({
  activityId,
  activityName,
  initialProducts,
  lotLabel,
  returnTo,
  lotId,
  activityOptions,
}: {
  activityId: string;
  activityName: string;
  initialProducts: QuickProduct[];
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
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    setMessage("");
    const parsed = quickExecutionSchema.safeParse({
      clientId: crypto.randomUUID(),
      plannedActivityId: activityId,
      outcome,
      executionDate: date,
      estimatedDate: estimated,
      note: note || undefined,
      durationSeconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
      products: products.map((product) => ({
        plannedProductId: product.plannedProductId,
        applied: product.applied,
        reason: product.applied ? undefined : product.state === "descontinuado" ? "Producto histórico; sustitución por confirmar" : "Sin existencia",
      })),
    });

    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? "Revisa el registro.");
      setSaving(false);
      return;
    }

    try {
      if (!navigator.onLine) throw new Error("offline");
      const response = await fetch("/api/executions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) throw new Error("server");
      setMessage("Registro guardado. Los detalles pendientes quedaron visibles.");
      setTimeout(() => router.push(returnTo), 900);
    } catch {
      await queueExecution(parsed.data);
      setMessage("Sin conexión: el registro quedó seguro y pendiente de enviar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card quick-card">
      <Link className="back-link" href={returnTo}>← Regresar sin guardar</Link>
      <span className="eyebrow">Registro rápido · nivel 1</span>
      <h2 style={{ marginTop: ".35rem" }}>{activityName}</h2>
      <p className="muted">{lotLabel} · registra lo esencial ahora; completa costos y detalles después.</p>

      <label style={{ marginTop: "1.2rem" }}>Actividad del lote
        <select value={activityId} onChange={(event) => router.push(`/lotes/${lotId}/ejecucion/rapido?actividad=${event.target.value}&returnTo=${encodeURIComponent(returnTo)}`)}>
          {activityOptions.map((activity) => <option value={activity.id} key={activity.id}>{activity.code} · {activity.name}</option>)}
        </select>
      </label>

      <h3 style={{ marginTop: "1.4rem" }}>¿Qué pasó?</h3>
      <div className="outcomes">
        {([
          ["completa", "✓", "Completa"],
          ["parcial", "◐", "Parcial"],
          ["no_realizada", "×", "No se hizo"],
        ] as const).map(([value, icon, label]) => (
          <button type="button" className="outcome" data-selected={outcome === value} onClick={() => setOutcome(value)} key={value}>
            <span className="symbol">{icon}</span><span>{label}</span>
          </button>
        ))}
      </div>

      <div className="form-grid">
        <label>Fecha de ejecución<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label style={{ display: "flex", alignItems: "center", marginTop: "1.5rem" }}>
          <input style={{ width: 20, minHeight: 20 }} type="checkbox" checked={estimated} onChange={(event) => setEstimated(event.target.checked)} />
          Fecha estimada
        </label>
      </div>

      <h3 style={{ marginTop: "1.4rem" }}>Productos precargados</h3>
      <div className="task-list">
        {!products.length ? <div className="empty-state">Esta actividad todavía no tiene productos planificados vinculados.</div> : null}
        {products.map((product, index) => (
          <label className="product-check" key={product.plannedProductId}>
            <input
              type="checkbox"
              checked={product.applied}
              onChange={(event) =>
                setProducts((current) =>
                  current.map((item, currentIndex) =>
                    currentIndex === index ? { ...item, applied: event.target.checked } : item,
                  ),
                )
              }
            />
            <span><strong>{product.name}</strong><br /><span className={product.state === "descontinuado" ? "danger-text" : "muted"}>{product.amount}{product.state === "descontinuado" ? " · histórico: confirme la sustitución" : !product.applied ? " · motivo: sin existencia" : ""}</span></span>
          </label>
        ))}
      </div>

      <label style={{ marginTop: "1rem" }}>Nota opcional<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Observación breve de campo" /></label>
      <div className="notice" style={{ marginTop: "1rem" }}>Faltan costo, área exacta, método y clima. El registro no será bloqueado.</div>
      {message && <div className="toast" role="status" style={{ marginTop: "1rem" }}>{message}</div>}
      <div className="save-bar">
        <button type="button" onClick={submit} disabled={saving}>{saving ? "Guardando…" : "Guardar ahora"}</button>
        <Link className="button ghost" href={returnTo}>Cancelar y regresar</Link>
        <small className="muted">La duración se mide automáticamente para la meta de ≤90 segundos.</small>
      </div>
    </div>
  );
}
