import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LotTabs } from "@/components/lot-tabs";
import { lotById, lotProgramInfo } from "@/lib/data";
import { formatDate } from "@/lib/presentation";

export default async function LotLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [lot, program] = await Promise.all([lotById(id), lotProgramInfo(id)]);
  if (!lot) notFound();
  return (
    <div className="content lot-workspace">
      <header className="lot-header">
        <div>
          <span className="eyebrow">{lot.code} · {lot.crop}</span>
          <h1>{lot.name}</h1>
          <p className="subtitle">Siembra {formatDate(lot.plantingDate)} · {lot.areaM2.toLocaleString("es-CR")} m² · {lot.variety ?? "Variedad por confirmar"}</p>
        </div>
        <div className="dds-badge"><small>Día del cultivo</small><strong>{lot.dds >= 0 ? `DDS ${lot.dds}` : `D${lot.dds}`}</strong><span className={`pill ${lot.status === "activo" ? "green" : "gray"}`}>{lot.status}</span></div>
      </header>
      <div className="program-strip">
        <div><small>Programa asignado a este lote</small><strong>{program ? `${program.name} · versión ${program.version}` : "Programa manual o sin versión identificada"}</strong></div>
        <div><strong>{program?.activities ?? 0} actividades propias</strong><span>Copiadas al crear el lote; sus fechas se calculan desde D0 y no cambian las de otros lotes.</span></div>
      </div>
      <LotTabs lotId={lot.id} />
      <div className="lot-page">{children}</div>
    </div>
  );
}
