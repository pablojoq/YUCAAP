import { pendingForLot } from "@/lib/data";

export const metadata = { title: "Pendientes del lote" };

export default async function LotPendingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pending = await pendingForLot(id);
  return <>
    <div className="page-head compact-head"><div><span className="eyebrow">Calidad del dato</span><h2>Pendientes del lote</h2><p className="subtitle">Cada pendiente debe completar también el registro que le dio origen.</p></div></div>
    {pending.length ? <div className="table-wrap"><table><thead><tr><th>Código</th><th>Dato faltante</th><th>Tipo</th><th>Responsable</th><th>Antigüedad</th><th>Prioridad</th><th></th></tr></thead><tbody>{pending.map((item) => <tr key={item.id}><td><strong>{item.code}</strong></td><td>{item.missing}</td><td>{item.type}</td><td>{item.responsible}</td><td>{item.ageDays} días</td><td><span className={`pill ${item.priority === "alta" ? "red" : item.priority === "media" ? "amber" : "gray"}`}>{item.priority}</span></td><td><button className="button ghost" type="button">Resolver</button></td></tr>)}</tbody></table></div> : <div className="card empty-state">Este lote no tiene pendientes abiertos.</div>}
  </>;
}
