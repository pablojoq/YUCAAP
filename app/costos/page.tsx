import { activeLot, costsForLot } from "@/lib/data";

export const metadata = { title: "Costos" };

const crc = (value: number) => new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(value);

export default async function CostsPage() {
  const lot = await activeLot();
  const costs = await costsForLot(lot);
  return (
    <div className="content">
      <div className="page-head"><div><span className="eyebrow">Solo propietario</span><h1>Costos reconciliables</h1><p className="subtitle">Los montos estimados y por confirmar nunca se mezclan con el total real.</p></div><button>＋ Nuevo gasto</button></div>
      <div className="grid metrics">
        <article className="card metric good"><small>Confirmado</small><div className="value">{crc(costs.confirmed)}</div></article>
        <article className="card metric warn"><small>Estimado</small><div className="value">{crc(costs.estimated)}</div></article>
        <article className="card metric danger"><small>Por confirmar</small><div className="value">{costs.unconfirmedCount} ítems</div></article>
        <article className="card metric"><small>Costo por planta</small><div className="value">{crc(costs.perPlant)}</div><small>Base disponible</small></article>
      </div>
      <section className="card section">
        <div className="section-title"><h2>Contrato preparación de terreno</h2><span className="pill green">Cuadra ₡70.000</span></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Actividad</th><th>Categoría</th><th>Asignación</th><th>Estado</th></tr></thead>
          <tbody>
            {costs.rows.map((item) => <tr key={item.id}><td>{item.description}</td><td>{item.category}</td><td>{crc(item.amount)}</td><td><span className={`pill ${item.state === "real" ? "green" : "amber"}`}>{item.state}</span></td></tr>)}
          </tbody>
        </table></div>
      </section>
    </div>
  );
}
