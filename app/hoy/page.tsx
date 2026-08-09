import Link from "next/link";
import { lotActivities, lots, type LotSummary } from "@/lib/data";
import type { PlannedActivity } from "@/lib/domain/types";
import { agriculturalToday, asUtcDate, situation, windowDates } from "@/lib/domain/schedule";
import { formatDate, situationLabels, situationTone } from "@/lib/presentation";

export const metadata = { title: "Hoy" };

type AgendaItem = { lot: LotSummary; activity: PlannedActivity };

function TaskRow({ item, action = "Registrar" }: { item: AgendaItem; action?: string }) {
  const { lot, activity } = item;
  const state = situation(activity);
  const window = windowDates(activity);
  const date = new Date(`${activity.scheduledDate}T12:00:00Z`);
  const month = new Intl.DateTimeFormat("es-CR", { month: "short", timeZone: "UTC" }).format(date).replace(".", "").toUpperCase();
  const day = new Intl.DateTimeFormat("es-CR", { day: "2-digit", timeZone: "UTC" }).format(date);
  return (
    <article className="task">
      <div className="date"><span>{month}</span><strong>{day}</strong></div>
      <div>
        <h3>{activity.name}</h3>
        <p>{lot.code} · DDS {activity.dayOffset ?? "—"} · ventana {formatDate(window.start)}–{formatDate(window.end)}</p>
      </div>
      <div className="task-actions">
        <span className={`pill ${situationTone(state)}`}>{situationLabels[state]}</span>
        <Link className="button" href={`/lotes/${lot.id}/ejecucion/rapido?actividad=${activity.id}&returnTo=${encodeURIComponent("/hoy")}`}>{action}</Link>
      </div>
    </article>
  );
}

export default async function TodayPage() {
  const availableLots = await lots();
  const programs = await Promise.all(availableLots.map(async (lot) => ({ lot, activities: await lotActivities(lot.id) })));
  const agenda = programs.flatMap(({ lot, activities }) => activities.map((activity) => ({ lot, activity })));
  const overdue = agenda.filter(({ activity }) => situation(activity) === "atrasada");
  const decisions = agenda.filter(({ activity }) => situation(activity) === "pendiente_decision");
  const now = new Date();
  const fieldToday = agriculturalToday();
  const sevenDays = new Date(fieldToday.getTime() + 7 * 86_400_000);
  const upcoming = agenda.filter(({ activity }) => {
    const state = situation(activity, fieldToday);
    const starts = asUtcDate(windowDates(activity).start);
    return ["programada", "en_ventana"].includes(state) && starts <= sevenDays;
  });

  return (
    <div className="content">
      <div className="page-head">
        <div>
          <span className="eyebrow">{new Intl.DateTimeFormat("es-CR", { dateStyle: "full", timeZone: "America/Costa_Rica" }).format(now)}</span>
          <h1>Agenda de campo</h1>
          <p className="subtitle">Prioridades de todos los lotes, calculadas con la fecha de siembra y la ventana de cada actividad.</p>
        </div>
        <Link className="button secondary" href="/lotes">Ver lotes</Link>
      </div>

      <section className="section">
        <div className="section-title"><h2>Vencidas</h2><span className={`pill ${overdue.length ? "red" : "green"}`}>{overdue.length} requieren atención</span></div>
        <div className="task-list">
          {overdue.length ? overdue.map((item) => <TaskRow item={item} key={item.activity.id} />) : <div className="empty-state">No hay actividades obligatorias vencidas.</div>}
        </div>
      </section>

      <div className="grid two section">
        <section className="card">
          <div className="section-title"><h2>Próximos 7 días</h2><span className="pill gray">{upcoming.length} labores</span></div>
          <div className="task-list">
            {upcoming.length ? upcoming.map((item) => <TaskRow item={item} key={item.activity.id} />) : <div className="empty-state">No hay labores que entren en ventana durante los próximos siete días.</div>}
          </div>
        </section>
        <section className="card">
          <div className="section-title"><h2>Decisiones técnicas</h2><span className="pill amber">{decisions.length} por evaluar</span></div>
          <div className="task-list">
            {decisions.length ? decisions.map((item) => <TaskRow item={item} action="Evaluar" key={item.activity.id} />) : <div className="empty-state">No hay actividades condicionales pendientes.</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
