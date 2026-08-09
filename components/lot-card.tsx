import Link from "next/link";
import type { LotSummary } from "@/lib/data";
import type { ReturnTypeProgramMetrics } from "@/lib/domain/metrics";
import { formatDate } from "@/lib/presentation";

export function LotCard({ lot, metrics }: { lot: LotSummary; metrics: ReturnTypeProgramMetrics }) {
  return (
    <article className="card lot-card">
      <header>
        <div><span className="eyebrow">{lot.code}</span><h2>{lot.name}</h2></div>
        <span className={`pill ${lot.status === "activo" ? "green" : "gray"}`}>{lot.status}</span>
      </header>
      <div className="lot-facts">
        <div><small>Siembra (D0)</small><strong>{formatDate(lot.plantingDate)}</strong></div>
        <div><small>Día del cultivo</small><strong>{lot.dds >= 0 ? `DDS ${lot.dds}` : `D${lot.dds}`}</strong></div>
        <div><small>Área</small><strong>{lot.areaM2.toLocaleString("es-CR")} m²</strong></div>
      </div>
      <div className="lot-progress">
        <div><span>Labores obligatorias que ya correspondían</span><strong>{metrics.dueCompleted} de {metrics.dueMandatory}</strong></div>
        <div className="progress"><span style={{ width: `${metrics.mandatoryCompliance}%` }} /></div>
        <small className="muted">{metrics.mandatoryCompliance}% · {metrics.duePartial} parciales · las futuras no cuentan</small>
      </div>
      <footer>
        <span className={metrics.overdue ? "danger-text" : "muted"}>{metrics.overdue} vencidas</span>
        <span className="muted">{metrics.executed} ejecutadas · {metrics.pendingDecision} por decidir</span>
        <Link className="button" href={`/lotes/${lot.id}`}>Abrir lote</Link>
      </footer>
    </article>
  );
}
