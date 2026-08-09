import Link from "next/link";
import { LotCard } from "@/components/lot-card";
import { costsForLot, lotActivities, lots, pendingForLot } from "@/lib/data";
import { pilotMetrics, programMetrics } from "@/lib/domain/metrics";
import { formatDate } from "@/lib/presentation";

export const metadata = { title: "Panel del propietario" };

const crc = (value: number) => new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(value);

export default async function OwnerDashboard() {
  const available = await lots();
  const portfolio = await Promise.all(available.map(async (lot) => {
    const [activities, costs, pending] = await Promise.all([lotActivities(lot.id), costsForLot(lot), pendingForLot(lot.id)]);
    return { lot, activities, costs, pending, metrics: programMetrics(activities) };
  }));
  const allActivities = portfolio.flatMap((entry) => entry.activities);
  const adoption = pilotMetrics(allActivities);
  const confirmed = portfolio.reduce((total, entry) => total + entry.costs.confirmed, 0);
  const overdue = portfolio.reduce((total, entry) => total + entry.metrics.overdue, 0);
  const pending = portfolio.reduce((total, entry) => total + entry.pending.length, 0);
  const latest = portfolio.flatMap(({ lot, activities }) => activities.flatMap((activity) => activity.execution ? [{ lot, activity, execution: activity.execution }] : []))
    .sort((a, b) => b.execution.date.localeCompare(a.execution.date)).slice(0, 5);

  return (
    <div className="content">
      <div className="page-head">
        <div><span className="eyebrow">Vista de la operación</span><h1>Estado de los lotes</h1><p className="subtitle">Cumplimiento agronómico, adopción y costos reales, sin mezclar actividades futuras ni datos por confirmar.</p></div>
        <Link className="button" href="/lotes">Ver todos los lotes</Link>
      </div>

      <div className="grid metrics">
        <article className="card metric good"><small>Lotes activos</small><div className="value">{available.filter((lot) => lot.status === "activo").length}</div><small>{available.length} lotes totales</small></article>
        <article className="card metric danger"><small>Actividades vencidas</small><div className="value">{overdue}</div><small>En toda la operación</small></article>
        <article className="card metric"><small>Costo confirmado</small><div className="value">{crc(confirmed)}</div><small>No incluye estimados</small></article>
        <article className="card metric warn"><small>Pendientes abiertos</small><div className="value">{pending}</div><small>Datos por completar</small></article>
      </div>

      <section className="section">
        <div className="section-title"><div><span className="eyebrow">Comparación directa</span><h2>Lote por lote</h2></div></div>
        {portfolio.length ? <div className="lot-grid">{portfolio.map(({ lot, metrics }) => <LotCard key={lot.id} lot={lot} metrics={metrics} />)}</div> : <div className="card empty-state">No hay lotes disponibles.</div>}
      </section>

      <div className="grid two section">
        <section className="card">
          <div className="section-title"><div><span className="eyebrow">Indicadores del piloto</span><h2>Adopción del registro</h2></div><span className="pill green">Datos reales</span></div>
          <div className="adoption-row"><header><span>Registros directos del operador</span><strong>{adoption.directRate}%</strong></header><div className="progress"><span style={{ width: `${adoption.directRate}%` }} /></div><small className="muted">Meta ≥70%</small></div>
          <div className="adoption-row"><header><span>Registrados dentro de 24 horas</span><strong>{adoption.timelyRate}%</strong></header><div className="progress"><span style={{ width: `${adoption.timelyRate}%` }} /></div><small className="muted">Meta ≥80%</small></div>
          <div className="adoption-row"><header><span>Mediana de captura</span><strong>{adoption.medianSeconds} s</strong></header><div className="progress"><span style={{ width: `${Math.min(100, adoption.medianSeconds / 90 * 100)}%` }} /></div><small className="muted">Meta ≤90 s</small></div>
        </section>
        <section className="card">
          <div className="section-title"><h2>Últimos registros</h2><span className="pill amber">{adoption.incomplete} incompletos</span></div>
          <div className="task-list">
            {latest.length ? latest.map(({ lot, activity, execution }) => <article className="task compact-task" key={activity.id}><div><h3>{activity.name}</h3><p>{lot.code} · {formatDate(execution.date)} · {execution.direct ? "directo" : "indirecto"}</p></div><span className={`pill ${execution.complete ? "green" : "amber"}`}>{execution.complete ? "Completo" : "Incompleto"}</span></article>) : <div className="empty-state">Aún no hay ejecuciones registradas.</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
