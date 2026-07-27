import { activeLot, pendingForLot } from "@/lib/data";

export const metadata = { title: "Pendientes" };

export default async function PendingPage() {
  const lot = await activeLot();
  const pending = await pendingForLot(lot.id);
  return (
    <div className="content">
      <div className="page-head"><div><span className="eyebrow">Calidad del dato</span><h1>Pendientes accionables</h1><p className="subtitle">Resolver significa registrar el valor faltante y actualizar su origen en una sola operación.</p></div><button>Exportar CSV</button></div>
      <div className="table-wrap"><table>
        <thead><tr><th>Código</th><th>Dato faltante</th><th>Tipo</th><th>Responsable</th><th>Antigüedad</th><th>Prioridad</th><th></th></tr></thead>
        <tbody>{pending.map((item) => <tr key={item.id}><td><strong>{item.code}</strong></td><td>{item.missing}</td><td>{item.type}</td><td>{item.responsible}</td><td>{item.ageDays} días</td><td><span className={`pill ${item.priority === "alta" ? "red" : "amber"}`}>{item.priority}</span></td><td><button className="button ghost">Resolver</button></td></tr>)}</tbody>
      </table></div>
    </div>
  );
}
