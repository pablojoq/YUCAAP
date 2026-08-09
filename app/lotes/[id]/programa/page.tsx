import Link from "next/link";
import { lotActivities } from "@/lib/data";
import { programMetrics } from "@/lib/domain/metrics";
import { situation, windowDates } from "@/lib/domain/schedule";
import { formatDate, situationLabels, situationTone } from "@/lib/presentation";

export const metadata = { title: "Cronograma del lote" };

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const activities = await lotActivities(id);
  const metrics = programMetrics(activities);

  return (
    <>
      <div className="page-head compact-head">
        <div>
          <span className="eyebrow">Cronograma calculado desde D0</span>
          <h2>Programa del lote</h2>
          <p className="subtitle">Cada fecha se deriva de la siembra y del DDS de la actividad. Una reprogramación conserva la fecha original.</p>
        </div>
        <div className="page-actions">
          <Link className="button secondary" href={`/api/export/plan?format=xlsx&lot=${id}`}>Exportar Excel</Link>
          <Link className="button" href={`/lotes/${id}/ejecucion/rapido`}>+ Registrar</Link>
        </div>
      </div>

      <div className="schedule-summary" aria-label="Resumen del cronograma">
        <div><strong>{activities.length}</strong><span>actividades</span></div>
        <div><strong>{metrics.executed}</strong><span>ejecutadas</span></div>
        <div><strong>{metrics.overdue}</strong><span>vencidas</span></div>
        <div><strong>{metrics.inWindow}</strong><span>en ventana</span></div>
        <div><strong>{metrics.pendingDecision}</strong><span>por evaluar</span></div>
      </div>

      <div className="table-wrap schedule-table">
        <table>
          <thead>
            <tr><th>Orden</th><th>DDS</th><th>Actividad</th><th>Ventana</th><th>Fecha objetivo</th><th>Registro real</th><th>Estado</th><th></th></tr>
          </thead>
          <tbody>
            {activities.map((activity, index) => {
              const state = situation(activity);
              const window = windowDates(activity);
              return (
                <tr key={activity.id}>
                  <td><span className="sequence-number">{index + 1}</span></td>
                  <td><strong>{activity.dayOffset == null ? "—" : `DDS ${activity.dayOffset}`}</strong></td>
                  <td>
                    <strong>{activity.name}</strong><br />
                    <small className="muted">{activity.code} · {activity.phase ?? activity.category ?? "Sin etapa"}</small>
                  </td>
                  <td>{formatDate(window.start)}<br /><small className="muted">a {formatDate(window.end)}</small></td>
                  <td>{formatDate(activity.scheduledDate)}{activity.scheduledDate !== activity.originalDate ? <><br /><small className="muted">Original: {formatDate(activity.originalDate)}</small></> : null}</td>
                  <td>{activity.execution ? <>{formatDate(activity.execution.date)}<br /><small className="muted">{activity.execution.outcome}</small></> : <span className="muted">Sin registro</span>}</td>
                  <td><span className={`pill ${situationTone(state)}`}>{situationLabels[state]}</span></td>
                  <td><Link className="button ghost" href={`/lotes/${id}/ejecucion/rapido?actividad=${activity.id}`}>Abrir</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
