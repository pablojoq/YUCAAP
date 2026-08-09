import Link from "next/link";
import { notFound } from "next/navigation";
import { lotActivities, lotById, pendingForLot } from "@/lib/data";
import { programMetrics } from "@/lib/domain/metrics";
import { situation, windowDates } from "@/lib/domain/schedule";
import { formatDate, situationLabels, situationTone } from "@/lib/presentation";

export default async function LotOverview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lot = await lotById(id);
  if (!lot) notFound();
  const activities = await lotActivities(id);
  const pending = await pendingForLot(id);
  const metrics = programMetrics(activities);
  const overdue = activities.filter((activity) => situation(activity) === "atrasada");
  const next = activities.find((activity) => ["en_ventana", "programada", "pendiente_decision"].includes(situation(activity)));
  return (
    <>
      <div className="grid metrics">
        <article className="card metric good"><small>Labores obligatorias atendidas</small><div className="value">{metrics.dueCompleted}/{metrics.dueMandatory}</div><span className="pill green">{metrics.mandatoryCompliance}% incluyendo parciales</span><small className="metric-help">Solo cuenta lo que ya debía hacerse; una parcial vale media labor.</small></article>
        <article className="card metric danger"><small>Vencidas</small><div className="value">{metrics.overdue}</div><small>Requieren registro o decisión</small></article>
        <article className="card metric warn"><small>Decisiones técnicas</small><div className="value">{metrics.pendingDecision}</div><small>Condicionales por evaluar</small></article>
        <article className="card metric"><small>Pendientes de datos</small><div className="value">{pending.length}</div><small>Calidad del registro</small></article>
      </div>
      <div className="grid two section">
        <section className="card">
          <div className="section-title"><h2>Vencidas del lote</h2><Link href={`/lotes/${id}/programa`}>Ver cronograma completo</Link></div>
          <div className="task-list">
            {overdue.length ? overdue.map((activity) => {
              const state = situation(activity);
              const window = windowDates(activity);
              return <article className="task" key={activity.id}><div className="date"><span>Hasta</span><strong>{new Date(`${window.end}T12:00:00Z`).getUTCDate()}</strong></div><div><h3>{activity.name}</h3><p>{activity.code} · ventana terminó {formatDate(window.end)}</p></div><Link className="button" href={`/lotes/${id}/ejecucion/rapido?actividad=${activity.id}&returnTo=${encodeURIComponent(`/lotes/${id}`)}`}>{situationLabels[state]}</Link></article>;
            }) : <p className="muted">No hay actividades vencidas.</p>}
          </div>
        </section>
        <aside className="card">
          <span className="eyebrow">Siguiente hito</span>
          {next ? <><h2 style={{ marginTop: ".4rem" }}>{next.name}</h2><p className="subtitle">{next.code} · {formatDate(next.scheduledDate)}</p><span className={`pill ${situationTone(situation(next))}`} style={{ marginTop: "1rem" }}>{situationLabels[situation(next)]}</span></> : <><h2 style={{ marginTop: ".4rem" }}>Programa concluido</h2><p className="subtitle">No quedan actividades futuras en este programa.</p></>}
          <div className="lot-facts compact"><div><small>Población usada</small><strong>{lot.plants.toLocaleString("es-CR")}</strong></div><div><small>Base</small><strong>{lot.realPlants ? "Real" : "Teórica"}</strong></div></div>
        </aside>
      </div>
    </>
  );
}
