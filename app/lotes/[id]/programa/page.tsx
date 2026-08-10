import Link from "next/link";
import { lotActivities, pendingForLot } from "@/lib/data";
import { programMetrics } from "@/lib/domain/metrics";
import { situation, windowDates } from "@/lib/domain/schedule";
import { formatDate, situationLabels, situationTone } from "@/lib/presentation";

export const metadata = { title: "Cronograma del lote" };

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [activities, pending] = await Promise.all([lotActivities(id), pendingForLot(id)]);
  const metrics = programMetrics(activities);
  const plannedProductCount = activities.reduce((total, activity) => total + (activity.products?.length ?? 0), 0);
  const recipePending = pending.filter((item) => ["dosis_producto", "receta_actividad"].includes(item.field ?? ""));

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
          <Link className="button" href={`/lotes/${id}/ejecucion/rapido?returnTo=${encodeURIComponent(`/lotes/${id}/programa`)}`}>+ Registrar</Link>
        </div>
      </div>

      <div className="schedule-summary" aria-label="Resumen del cronograma">
        <div><strong>{activities.length}</strong><span>actividades</span></div>
        <div><strong>{metrics.executed}</strong><span>ejecutadas</span></div>
        <div><strong>{metrics.overdue}</strong><span>vencidas</span></div>
        <div><strong>{metrics.inWindow}</strong><span>en ventana</span></div>
        <div><strong>{metrics.pendingDecision}</strong><span>por evaluar</span></div>
      </div>

      {plannedProductCount === 0 ? <div className="notice product-warning"><strong>Productos aún no vinculados</strong><span>Las actividades y fechas ya están cargadas, pero las recetas del Excel todavía no se han migrado a Supabase. Por eso no aparecen productos en este cronograma ni en el registro.</span></div> : null}
      {recipePending.length ? <div className="notice product-warning"><strong>{recipePending.length} recetas requieren validación</strong><span>Los productos confirmados ya están calculados para este lote. Las dosis o recetas incompletas siguen separadas para evitar aplicaciones con datos inventados. <Link href={`/lotes/${id}/pendientes`}>Ver pendientes</Link></span></div> : null}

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
                    {activity.products?.length ? <div className="activity-products">{activity.products.map((product) => <span className={product.state === "descontinuado" ? "historical-product" : undefined} key={product.id}>{product.name} · {product.plannedAmount} {product.plannedUnit}{product.state === "descontinuado" ? " · histórico, confirmar sustitución" : ""}</span>)}</div> : null}
                  </td>
                  <td>{formatDate(window.start)}<br /><small className="muted">a {formatDate(window.end)}</small></td>
                  <td>{formatDate(activity.scheduledDate)}{activity.scheduledDate !== activity.originalDate ? <><br /><small className="muted">Original: {formatDate(activity.originalDate)}</small></> : null}</td>
                  <td>{activity.execution ? <>{formatDate(activity.execution.date)}<br /><small className="muted">{activity.execution.outcome}</small>{activity.execution.products?.length ? <div className="activity-products actual">{activity.execution.products.map((product, productIndex) => <span key={`${product.name}-${productIndex}`}>{product.applied ? "Aplicado" : "No aplicado"}: {product.name}{product.amount == null ? "" : ` · ${product.amount} ${product.unit ?? ""}`}</span>)}</div> : null}</> : <span className="muted">Sin registro</span>}</td>
                  <td><span className={`pill ${situationTone(state)}`}>{situationLabels[state]}</span></td>
                  <td>{activity.execution?.id
                    ? <Link className="button ghost" href={`/lotes/${id}/ejecuciones/${activity.execution.id}`}>{activity.execution.complete ? "Ver detalle" : "Completar"}</Link>
                    : <Link className="button ghost" href={`/lotes/${id}/ejecucion/rapido?actividad=${activity.id}&returnTo=${encodeURIComponent(`/lotes/${id}/programa`)}`}>Registrar</Link>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
