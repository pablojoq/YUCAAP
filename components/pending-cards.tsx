"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PendingItem } from "@/lib/data";

function PendingCard({ item, lotId, returnTo }: { item: PendingItem; lotId: string; returnTo: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const canResolveHere = item.field === "fecha_ejecucion";
  const detailHref = item.executionId ? `/lotes/${lotId}/ejecuciones/${item.executionId}` : null;
  const costHref = item.costId ? `/lotes/${lotId}/costos?editar=${item.costId}` : null;

  async function resolve() {
    setSaving(true);
    setMessage("");
    const response = await fetch(`/api/pending/${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }) });
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.error ?? "No se pudo resolver.");
      setSaving(false);
      return;
    }
    router.refresh();
  }

  return <article className="card pending-card">
    <header><span className={`pill ${item.priority === "alta" ? "red" : item.priority === "media" ? "amber" : "gray"}`}>{item.priority}</span><small>{item.code} · {item.ageDays} días</small></header>
    <div><span className="eyebrow">Dato faltante</span><h3>{item.missing}</h3><p>{item.recommendedAction ?? "Revisar y completar el registro de origen."}</p></div>
    {open && canResolveHere ? <div className="pending-resolver"><label>Fecha confirmada<input type="date" value={value} onChange={(event) => setValue(event.target.value)} /></label>{message ? <div className="notice error-notice" role="alert">{message}</div> : null}<div className="form-actions"><button className="button ghost" type="button" onClick={() => setOpen(false)}>Cancelar</button><button type="button" disabled={!value || saving} onClick={resolve}>{saving ? "Guardando…" : "Confirmar y resolver"}</button></div></div> : null}
    <footer>
      <span className="muted">{item.type} · {item.responsible}</span>
      <div className="page-actions">
        {detailHref ? <Link className="button" href={detailHref}>Completar registro</Link> : costHref ? <Link className="button" href={costHref}>Completar gasto</Link> : item.originActivityId ? <Link className="button ghost" href={`/lotes/${lotId}/ejecucion/rapido?actividad=${item.originActivityId}&returnTo=${encodeURIComponent(returnTo)}`}>Ver actividad</Link> : null}
        {canResolveHere ? <button type="button" onClick={() => setOpen(true)}>Resolver aquí</button> : !detailHref && !costHref ? <span className="pill gray">Editor específico pendiente</span> : null}
      </div>
    </footer>
  </article>;
}

export function PendingCards({ items, lotId }: { items: PendingItem[]; lotId: string }) {
  const returnTo = `/lotes/${lotId}/pendientes`;
  return <div className="pending-grid">{items.map((item) => <PendingCard item={item} lotId={lotId} returnTo={returnTo} key={item.id} />)}</div>;
}
