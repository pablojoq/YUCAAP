"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export function NewLotForm() {
  const router = useRouter();
  const [area, setArea] = useState("3000");
  const [rowDistance, setRowDistance] = useState("1.5");
  const [plantDistance, setPlantDistance] = useState("0.55");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const theoretical = useMemo(() => {
    const values = [Number(area), Number(rowDistance), Number(plantDistance)];
    return values.every((value) => value > 0) ? Math.floor(values[0] / (values[1] * values[2])) : 0;
  }, [area, rowDistance, plantDistance]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const realPlants = String(form.get("realPlants") ?? "").trim();
    const response = await fetch("/api/lots", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: form.get("code"), name: form.get("name"), crop: "yuca",
        variety: form.get("variety") || undefined,
        areaM2: area, plantingDate: form.get("plantingDate"),
        rowDistanceM: rowDistance, plantDistanceM: plantDistance,
        realPlants: realPlants ? Number(realPlants) : undefined,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error ?? "No se pudo crear el lote.");
      setSaving(false);
      return;
    }
    router.push(`/lotes/${result.id}`);
    router.refresh();
  }

  return <form className="card quick-card lot-form" onSubmit={submit}>
    <div className="form-grid">
      <label>Código del lote<input name="code" required maxLength={30} placeholder="YUCA L-02" /></label>
      <label>Nombre<input name="name" required maxLength={120} placeholder="Lote sur" /></label>
      <label>Fecha de siembra (D0)<input name="plantingDate" type="date" required /></label>
      <label>Variedad<input name="variety" placeholder="Opcional" /></label>
      <label>Área en m²<input value={area} onChange={(event) => setArea(event.target.value)} type="number" min="1" step="0.01" required /></label>
      <label>Distancia entre surcos (m)<input value={rowDistance} onChange={(event) => setRowDistance(event.target.value)} type="number" min="0.01" step="0.01" required /></label>
      <label>Distancia entre plantas (m)<input value={plantDistance} onChange={(event) => setPlantDistance(event.target.value)} type="number" min="0.01" step="0.01" required /></label>
      <label>Plantas reales<input name="realPlants" type="number" min="0" step="1" placeholder="Opcional" /></label>
    </div>
    <div className="notice program-explainer"><strong>Qué ocurrirá al guardar</strong><span>Se tomará la versión activa del programa base de yuca y se crearán sus actividades para este lote. Las fechas se calcularán como D0 + DDS y quedarán independientes de otros lotes.</span></div>
    <div className="calculated-value"><small>Población teórica calculada</small><strong>{theoretical.toLocaleString("es-CR")} plantas</strong></div>
    {error ? <div className="notice error-notice" role="alert">{error}</div> : null}
    <div className="form-actions"><Link className="button ghost" href="/lotes">Cancelar</Link><button disabled={saving} type="submit">{saving ? "Creando programa…" : "Crear lote y programa"}</button></div>
  </form>;
}
