import Link from "next/link";
import { activeLot, lotActivities } from "@/lib/data";
import { situation } from "@/lib/domain/schedule";

const labels = {
  programada: "Programada",
  en_ventana: "En ventana",
  atrasada: "Atrasada",
  ejecutada: "Ejecutada",
  parcial: "Parcial",
  cancelada: "Cancelada",
  no_requerida: "No requerida",
};

export const metadata = { title: "Plan vs. real" };

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const route = await params;
  const lot = await activeLot();
  const activities = await lotActivities(route.id);
  return (
    <div className="content">
      <div className="page-head">
        <div><span className="eyebrow">{lot.code} · programa vigente</span><h1>Plan vs. realidad</h1><p className="subtitle">El plan original permanece congelado. Toda reprogramación y desviación conserva motivo y autor.</p></div>
        <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}><Link className="button secondary" href={`/api/export/plan?format=xlsx&lot=${route.id}`}>Exportar Excel</Link><Link className="button" href={`/lotes/${route.id}/ejecucion/rapido`}>＋ Registrar</Link></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Código</th><th>Actividad</th><th>Plan original</th><th>Real</th><th>Estado</th><th>Acción</th></tr></thead>
          <tbody>
            {activities.map((activity) => {
              const state = situation(activity, new Date("2026-07-27T18:00:00Z"));
              return (
                <tr key={activity.id}>
                  <td><strong>{activity.code}</strong></td>
                  <td>{activity.name}<br /><small className="muted">{activity.conditional ? "Condicional" : activity.mandatory ? "Obligatoria" : "Opcional"}</small></td>
                  <td>{activity.originalDate}<br /><small className="muted">±{activity.windowMaxDays} días</small></td>
                  <td>{activity.execution?.date ?? "—"}<br /><small className="muted">{activity.execution?.outcome ?? "Sin registro"}</small></td>
                  <td><span className={`pill ${state === "atrasada" ? "red" : state === "parcial" ? "amber" : state === "ejecutada" || state === "no_requerida" ? "green" : "gray"}`}>{labels[state]}</span></td>
                  <td><Link className="button ghost" href={`/lotes/${route.id}/ejecucion/rapido?actividad=${activity.id}`}>Abrir</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
