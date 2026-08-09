import Link from "next/link";
import { LotCard } from "@/components/lot-card";
import { lots, lotActivities } from "@/lib/data";
import { programMetrics } from "@/lib/domain/metrics";

export const metadata = { title: "Lotes" };

export default async function LotsPage() {
  const available = await lots();
  const cards = await Promise.all(available.map(async (lot) => ({ lot, metrics: programMetrics(await lotActivities(lot.id)) })));
  return (
    <div className="content">
      <div className="page-head">
        <div><span className="eyebrow">Unidad principal de trabajo</span><h1>Lotes</h1><p className="subtitle">Cada lote conserva su propia fecha de siembra, cronograma, cumplimiento, registros y costos.</p></div>
        <Link className="button" href="/lotes/nuevo">+ Nuevo lote</Link>
      </div>
      {cards.length ? <div className="lot-grid">{cards.map(({ lot, metrics }) => <LotCard key={lot.id} lot={lot} metrics={metrics} />)}</div> : <div className="card empty-state"><h2>No hay lotes</h2><p>Crea el primer lote para generar su programa desde la fecha de siembra.</p></div>}
    </div>
  );
}
