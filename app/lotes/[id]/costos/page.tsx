import { notFound } from "next/navigation";
import { costsForLot, lotById } from "@/lib/data";

export const metadata = { title: "Costos del lote" };
const crc = (value: number) => new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(value);

export default async function LotCostsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lot = await lotById(id);
  if (!lot) notFound();
  const costs = await costsForLot(lot);
  return <>
    <div className="page-head compact-head"><div><span className="eyebrow">Solo propietario</span><h2>Costos del lote</h2><p className="subtitle">Los montos estimados y por confirmar no se mezclan con el total real.</p></div><button type="button">+ Nuevo gasto</button></div>
    <div className="grid metrics">
      <article className="card metric good"><small>Confirmado</small><div className="value">{crc(costs.confirmed)}</div></article>
      <article className="card metric warn"><small>Estimado</small><div className="value">{crc(costs.estimated)}</div></article>
      <article className="card metric danger"><small>Por confirmar</small><div className="value">{costs.unconfirmedCount}</div><small>ítems sin precio final</small></article>
      <article className="card metric"><small>Costo por planta</small><div className="value">{crc(costs.perPlant)}</div><small>{lot.plants.toLocaleString("es-CR")} plantas base</small></article>
    </div>
    <section className="card section">
      <div className="section-title"><h2>Movimientos del lote</h2><span className="pill gray">{costs.rows.length} registros</span></div>
      {costs.rows.length ? <div className="table-wrap"><table><thead><tr><th>Descripción</th><th>Categoría</th><th>Monto</th><th>Estado</th></tr></thead><tbody>{costs.rows.map((item) => <tr key={item.id}><td>{item.description}</td><td>{item.category}</td><td>{crc(item.amount)}</td><td><span className={`pill ${item.state === "real" ? "green" : "amber"}`}>{item.state.replace("_", " ")}</span></td></tr>)}</tbody></table></div> : <div className="empty-state">Todavía no hay costos registrados para este lote.</div>}
    </section>
  </>;
}
