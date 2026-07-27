import Link from "next/link";
import { activeLot, costsForLot, lotActivities, pendingForLot } from "@/lib/data";
import { pilotMetrics } from "@/lib/domain/metrics";

export const metadata = { title: "Panel del propietario" };

export default async function OwnerDashboard() {
  const lot = await activeLot();
  const activities = await lotActivities(lot.id);
  const costs = await costsForLot(lot);
  const pending = await pendingForLot(lot.id);
  const metrics = pilotMetrics(activities);
  return (
    <div className="content">
      <div className="page-head">
        <div><span className="eyebrow">Panel del propietario</span><h1>La finca, sin perseguir datos</h1><p className="subtitle">Separa la ejecución agronómica de la adopción del sistema y de la verdad financiera.</p></div>
        <button>＋ Nuevo lote</button>
      </div>

      <div className="grid metrics">
        <article className="card metric good"><small>Ejecutadas</small><div className="value">17/24</div><span className="pill green">71% del plan</span></article>
        <article className="card metric danger"><small>Vencidas</small><div className="value">2</div><span className="pill red">Atención hoy</span></article>
        <article className="card metric"><small>Costo confirmado</small><div className="value">{new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(costs.confirmed)}</div><small>{new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC" }).format(costs.confirmed / lot.areaM2)} por m²</small></article>
        <article className="card metric warn"><small>Pendientes abiertos</small><div className="value">{pending.length}</div><span className="pill amber">{costs.unconfirmedCount} costos por confirmar</span></article>
      </div>

      <div className="grid two section">
        <section className="card">
          <div className="section-title"><div><span className="eyebrow">Indicador clave</span><h2>Adopción · últimos 30 días</h2></div><span className="pill green">Piloto</span></div>
          <div className="adoption-row"><header><span>Registros directos del operador</span><strong>{metrics.directRate}%</strong></header><div className="progress"><span style={{ width: `${metrics.directRate}%` }} /></div><small className="muted">Meta ≥70%</small></div>
          <div className="adoption-row"><header><span>Registrados dentro de 24 horas</span><strong>{metrics.timelyRate}%</strong></header><div className="progress"><span style={{ width: `${metrics.timelyRate}%` }} /></div><small className="muted">Meta ≥80%</small></div>
          <div className="adoption-row"><header><span>Mediana de captura</span><strong>{metrics.medianSeconds} s</strong></header><div className="progress"><span style={{ width: `${Math.min(100, (metrics.medianSeconds / 90) * 100)}%` }} /></div><small className="muted">Meta ≤90 s</small></div>
        </section>
        <section className="card">
          <span className="eyebrow">{lot.code}</span><h2 style={{ marginTop: ".35rem" }}>Cumplimiento interpretable</h2>
          <div className="metric"><div className="value">{metrics.mandatoryCompliance}%</div><small>Obligatorias ejecutadas, con parciales a 0,5</small></div>
          <p className="subtitle" style={{ marginTop: "1rem" }}>Condicionales 2/6 · Omitidas 2 · Canceladas 0. El ahorro nunca se muestra sin cumplimiento.</p>
          <Link className="button secondary" href={`/lotes/${lot.id}/programa`} style={{ marginTop: "1rem" }}>Ver plan vs. real</Link>
        </section>
      </div>

      <section className="card section">
        <div className="section-title"><h2>Últimos registros</h2><span className="pill amber">{metrics.incomplete} sin completar</span></div>
        <div className="task-list">
          <article className="task"><div className="date"><span>JUL</span><strong>21</strong></div><div><h3>Desyerba manual</h3><p>Andrey · directo · falta costo</p></div><span className="pill amber">Incompleto</span></article>
          <article className="task"><div className="date"><span>JUL</span><strong>04</strong></div><div><h3>Fertilización edáfica</h3><p>Pablo · registro indirecto</p></div><span className="pill green">Completo</span></article>
        </div>
      </section>
    </div>
  );
}
