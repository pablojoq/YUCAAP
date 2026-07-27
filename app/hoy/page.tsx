import Link from "next/link";
import { activeLot, lotActivities } from "@/lib/data";
import { situation } from "@/lib/domain/schedule";

export const metadata = { title: "Hoy" };

export default async function TodayPage() {
  const lot = await activeLot();
  const activities = await lotActivities(lot.id);
  const overdue = activities.filter((item) => situation(item) === "atrasada").slice(0, 2);
  const upcoming = activities.filter((item) => ["programada", "en_ventana"].includes(situation(item))).slice(0, 2);
  return (
    <div className="content">
      <div className="page-head">
        <div><span className="eyebrow">{new Intl.DateTimeFormat("es-CR", { dateStyle: "full" }).format(new Date())}</span><h1>Buenos días, Andrey</h1><p className="subtitle">{lot.code} · {lot.areaM2.toLocaleString("es-CR")} m² · {lot.plants.toLocaleString("es-CR")} plantas teóricas</p></div>
        <Link className="button" href={`/lotes/${lot.id}/ejecucion/rapido`}>＋ Registrar actividad</Link>
      </div>

      <section className="section">
        <div className="section-title"><h2>Vencidas</h2><span className="pill red">{overdue.length} requieren atención</span></div>
        <div className="task-list">
          {overdue.map((task, index) => (
            <article className="task" key={task.id}>
              <div className="date"><span>JUN</span><strong>{index ? "04" : "25"}</strong></div>
              <div><h3>{task.name}</h3><p>Ventana vencida · hace {index ? 18 : 27} días</p></div>
              <Link className="button" href={`/lotes/${lot.id}/ejecucion/rapido?actividad=${task.id}`}>Registrar</Link>
            </article>
          ))}
        </div>
      </section>

      <div className="grid two section">
        <section className="card">
          <div className="section-title"><h2>Próximos 7 días</h2><span className="pill gray">2 labores</span></div>
          <div className="task-list">
            {upcoming.map((task, index) => (
              <article className="task" key={task.id}>
                <div className="date"><span>{index ? "AGO" : "JUL"}</span><strong>{index ? "01" : "28"}</strong></div>
                <div><h3>{task.name}</h3><p>{task.conditional ? "Condicional · requiere decisión" : "Ventana 26–31 jul"}</p></div>
                <span className={`pill ${task.conditional ? "amber" : "green"}`}>{task.conditional ? "Evaluar" : "Próxima"}</span>
              </article>
            ))}
          </div>
        </section>
        <aside className="card">
          <span className="eyebrow">Sincronización</span><h2 style={{ marginTop: ".4rem" }}>Todo al día</h2>
          <p className="subtitle">Los registros enviados están respaldados. La cola local solo almacena ejecuciones, nunca costos.</p>
          <div className="notice" style={{ marginTop: "1rem" }}>La conectividad de campo aún debe medirse con el protocolo E0.</div>
        </aside>
      </div>
    </div>
  );
}
