"use client";
import { useEffect, useState } from "react";
import { Icon } from "./icon";
import {
  evidenceText,
  formatSfeDose,
  referenceDose,
  situationText,
  type CatalogEntry,
  type SfeDose,
} from "@/lib/field/sfe";

/** Ficha SFE de referencia. La dosis sólo se aplica si la persona toca «Usar». */
export function CatalogCard({
  entry,
  onUse,
  onUnlink,
}: {
  entry: CatalogEntry;
  onUse?: (value: number, unit: SfeDose["unit"]) => void;
  onUnlink?: () => void;
}) {
  const dose = referenceDose(entry);
  const literal = entry.dosisEtiqueta ?? entry.dosisLiteral;
  return (
    <div className={`catalog-card sfe-${entry.situacion}`}>
      <p className="catalog-status">
        <Icon name={entry.situacion === "activo" ? "check" : "alert"} />
        {situationText[entry.situacion]}
      </p>
      <p className="catalog-meta">
        {entry.registro && <>Registro {entry.registro}</>}
        {entry.empresa && <> · {entry.empresa}</>}
        {entry.vencimiento && <> · Vence {entry.vencimiento}</>}
      </p>
      {entry.composicion && <p className="small-text">{entry.composicion}</p>}
      {literal && (
        <div className="catalog-dose">
          <span className="eyebrow">Dosis de referencia</span>
          <strong>{dose ? formatSfeDose(dose) : literal}</strong>
          {dose && literal !== formatSfeDose(dose) && <small>Ficha: «{literal}»</small>}
          {dose && !dose.perYear && onUse && (
            <div className="chip-row wrap">
              <button type="button" className="chip" onClick={() => onUse(dose.min, dose.unit)}>
                Usar {dose.min.toLocaleString("es-CR")} {dose.unit}
              </button>
              {dose.max !== dose.min && (
                <button type="button" className="chip" onClick={() => onUse(dose.max, dose.unit)}>
                  Usar {dose.max.toLocaleString("es-CR")} {dose.unit}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {(entry.intervalo || entry.carencia || entry.reingreso) && (
        <ul className="catalog-facts">
          {entry.intervalo && <li>Intervalo: {entry.intervalo}</li>}
          {entry.carencia && <li>Carencia: {entry.carencia}</li>}
          {entry.reingreso && <li>Reingreso: {entry.reingreso}</li>}
        </ul>
      )}
      {entry.alcance && <p className="small-text">{entry.alcance}</p>}
      {entry.nota && <p className="small-text">Nota: {entry.nota}</p>}
      <p className="small-text">
        {evidenceText(entry.evidencia)}
        {evidenceText(entry.evidencia) ? " · " : ""}
        Consulta la etiqueta antes de aplicar.
      </p>
      <div className="catalog-links">
        {entry.urlSfe && (
          <a href={entry.urlSfe} target="_blank" rel="noreferrer">
            Ver en el SFE
          </a>
        )}
        {entry.urlEtiqueta && (
          <a href={entry.urlEtiqueta} target="_blank" rel="noreferrer">
            Ver etiqueta
          </a>
        )}
        {onUnlink && (
          <button type="button" className="text-button" onClick={onUnlink}>
            Quitar vínculo
          </button>
        )}
      </div>
    </div>
  );
}

/** Sugerencias del catálogo SFE mientras se escribe el nombre. */
export function CatalogSuggestions({
  query,
  enabled,
  onPick,
}: {
  query: string;
  enabled: boolean;
  onPick: (entry: CatalogEntry) => void;
}) {
  const [results, setResults] = useState<CatalogEntry[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const q = query.trim();
    if (!enabled || q.length < 3) {
      setResults([]);
      setState("idle");
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setState("loading");
      try {
        const r = await fetch(`/api/catalogo?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setResults(d.results ?? []);
        setState("idle");
      } catch (e) {
        if (controller.signal.aborted) return;
        setMessage(e instanceof Error ? e.message : "");
        setState("error");
      }
    }, 300);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, enabled]);
  if (!enabled || query.trim().length < 3) return null;
  return (
    <div className="catalog-suggestions" role="listbox" aria-label="Sugerencias del catálogo SFE">
      <span className="eyebrow">Catálogo SFE de yuca</span>
      {state === "loading" && <p className="small-text">Buscando…</p>}
      {state === "error" && <p className="small-text">{message || "Catálogo no disponible sin conexión."}</p>}
      {state === "idle" && !results.length && (
        <p className="small-text">No aparece en el catálogo SFE de yuca. Puedes crearlo igual.</p>
      )}
      {results.map((r) => {
        const dose = referenceDose(r);
        return (
          <button type="button" role="option" aria-selected="false" className="catalog-option" key={r.id} onClick={() => onPick(r)}>
            <span>
              <strong>{r.marca}</strong>
              <small>{(r.composicion ?? r.ingredientes ?? r.empresa ?? "").slice(0, 90)}</small>
            </span>
            <span className={`catalog-tag sfe-${r.situacion}`}>
              {r.situacion === "activo" ? (dose ? formatSfeDose(dose) : "Registrado") : r.situacion === "revisar" ? "Por aclarar" : r.situacion === "cancelado" ? "Cancelado" : "De grupo"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
