import { PendingCards } from "@/components/pending-cards";
import { pendingForLot } from "@/lib/data";

export const metadata = { title: "Pendientes del lote" };

export default async function LotPendingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pending = await pendingForLot(id);
  return <>
    <div className="page-head compact-head"><div><span className="eyebrow">Calidad del dato</span><h2>Qué falta resolver</h2><p className="subtitle">Abre el registro de origen, completa el dato y regresa automáticamente a esta lista.</p></div><span className="pill amber">{pending.length} abiertos</span></div>
    {pending.length ? <PendingCards items={pending} lotId={id} /> : <div className="card empty-state">Este lote no tiene pendientes abiertos.</div>}
  </>;
}
