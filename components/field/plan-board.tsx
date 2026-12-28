"use client";
// Vista del plan base: Lista (por etapa y periodo) y Tiempo (cronograma tipo Gantt).
import { useEffect, useRef, useState } from "react";
import {
  phaseNames,
  phases,
  sortedActivities,
  type Phase,
  type PlanActivity,
  type Product,
} from "@/lib/field/domain";
import {
  axisLabel,
  lowerFirst,
  cycleRange,
  describeTiming,
  periodLabel,
  stageRange,
  type PlanConfig,
} from "@/lib/field/timing";
import { Icon } from "./icon";

type Stage = Phase | "todo";
const stageIcon = (p: Phase) => (p === "preparacion" ? "tractor" : p === "vegetativo" ? "leaf" : "root");
const VIEW_KEY = "yucaapp-plan-view";

export function PlanBoard({
  activities,
  config,
  products,
  editing,
  onOpen,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  activities: PlanActivity[];
  config: PlanConfig;
  products: Product[];
  editing: boolean;
  onOpen: (a: PlanActivity) => void;
  onEdit: (a: PlanActivity) => void;
  onDuplicate: (a: PlanActivity) => void;
  onDelete: (a: PlanActivity) => void;
}) {
  const [view, setView] = useState<"lista" | "tiempo">("lista");
  const [stage, setStage] = useState<Stage>(() => {
    const first = phases.find((p) => activities.some((a) => a.phase === p));
    return first ?? "vegetativo";
  });
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === "lista" || saved === "tiempo") setView(saved);
    } catch {}
  }, []);
  function choose(v: "lista" | "tiempo") {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  }
  const shown = sortedActivities(activities).filter((a) => stage === "todo" || a.phase === stage);
  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? "Producto histórico";
  return (
    <section className="plan-board">
      <div className="segmented" role="group" aria-label="Vista del plan">
        <button type="button" aria-pressed={view === "lista"} className={view === "lista" ? "on" : ""} onClick={() => choose("lista")}>
          Lista
        </button>
        <button type="button" aria-pressed={view === "tiempo"} className={view === "tiempo" ? "on" : ""} onClick={() => choose("tiempo")}>
          Tiempo
        </button>
      </div>
      <div className="stage-tabs" role="tablist" aria-label="Etapa">
        {[...phases, "todo" as const].map((p) => {
          const count = p === "todo" ? activities.length : activities.filter((a) => a.phase === p).length;
          return (
            <button key={p} type="button" role="tab" aria-selected={stage === p} className={stage === p ? "on" : ""} onClick={() => setStage(p)}>
              {p === "todo" ? "Todo" : phaseNames[p]}
              <small>{count}</small>
            </button>
          );
        })}
      </div>
      {stage !== "todo" && (
        <p className="small-text stage-range">
          {(() => {
            const [a, b] = stageRange(stage, config);
            return `${phaseNames[stage]}: ${lowerFirst(describeTiming(a, b))}${stage === "engrosamiento" ? " (fin: cosecha prevista)" : ""}`;
          })()}
        </p>
      )}
      {!shown.length ? (
        <p className="quiet-note">No hay labores en esta etapa.</p>
      ) : view === "lista" ? (
        <PlanList activities={shown} productName={productName} editing={editing} onOpen={onOpen} onEdit={onEdit} onDuplicate={onDuplicate} onDelete={onDelete} />
      ) : (
        <PlanGantt activities={shown} config={config} stage={stage} onOpen={onOpen} />
      )}
    </section>
  );
}

function PlanList({
  activities,
  productName,
  editing,
  onOpen,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  activities: PlanActivity[];
  productName: (id: string) => string;
  editing: boolean;
  onOpen: (a: PlanActivity) => void;
  onEdit: (a: PlanActivity) => void;
  onDuplicate: (a: PlanActivity) => void;
  onDelete: (a: PlanActivity) => void;
}) {
  const groups: { label: string; items: PlanActivity[] }[] = [];
  for (const a of activities) {
    const label = periodLabel(a.day);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(a);
    else groups.push({ label, items: [a] });
  }
  return (
    <div className="plan-list">
      {groups.map((g) => (
        <section key={g.label}>
          <h3 className="period-label">{g.label}</h3>
          {g.items.map((a) => (
            <article key={a.id} className={`plan-item phase-${a.phase}`}>
              <button type="button" className="plan-item-main" onClick={() => (editing ? onEdit(a) : onOpen(a))}>
                <span className={`activity-symbol phase-${a.phase}`}>
                  <Icon name={stageIcon(a.phase)} />
                </span>
                <span className="plan-item-text">
                  <strong>{a.name}</strong>
                  <span>{describeTiming(a.day, a.endDay)}</span>
                  {a.inputs.length > 0 && (
                    <span className="plan-item-inputs">
                      <Icon name="bottle" />
                      {a.inputs
                        .slice(0, 2)
                        .map((i) => `${productName(i.productId)} · ${i.dose} ${i.unit}`)
                        .join(" · ")}
                      {a.inputs.length > 2 ? ` · +${a.inputs.length - 2}` : ""}
                    </span>
                  )}
                </span>
              </button>
              {editing && (
                <span className="plan-item-actions">
                  <button type="button" className="icon-button" aria-label={`Editar ${a.name}`} onClick={() => onEdit(a)}>
                    <Icon name="edit" />
                  </button>
                  <button type="button" className="icon-button" aria-label={`Duplicar ${a.name}`} onClick={() => onDuplicate(a)}>
                    <Icon name="copy" />
                  </button>
                  <button type="button" className="icon-button danger" aria-label={`Eliminar ${a.name}`} onClick={() => onDelete(a)}>
                    <Icon name="trash" />
                  </button>
                </span>
              )}
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

function PlanGantt({
  activities,
  config,
  stage,
  onOpen,
}: {
  activities: PlanActivity[];
  config: PlanConfig;
  stage: Stage;
  onOpen: (a: PlanActivity) => void;
}) {
  // En una etapa, la vista se ajusta a sus labores (con un pequeño margen) y conserva la
  // siembra como referencia; el ciclo completo muestra hasta la cosecha.
  const days = activities.flatMap((a) => [a.day, a.endDay ?? a.day]);
  let min: number, max: number;
  if (stage !== "todo" && days.length) {
    const lo = Math.min(...days), hi = Math.max(...days);
    const pad = Math.max(2, Math.round((hi - lo) * 0.08));
    min = stage === "vegetativo" ? Math.min(0, lo - pad) : lo - pad;
    max = stage === "preparacion" ? Math.max(0, hi + 1) : hi + pad;
    if (stage === "vegetativo" && lo >= 0) min = 0;
  } else {
    const [r0, r1] = stage === "todo" ? cycleRange(config, activities) : stageRange(stage, config);
    min = Math.min(r0, ...days);
    max = Math.max(r1, ...days);
  }
  const span = Math.max(1, max - min);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(160, el.clientWidth - 12)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const lane = Math.round(width * zoom);
  const x = (d: number) => ((d - min) / span) * lane;
  const step = [7, 14, 30, 60, 90].find((s) => (span / s) * (90 / zoom) <= lane) ?? 120;
  const grid: number[] = [];
  for (let d = Math.ceil(min / step) * step; d <= max; d += step) grid.push(d);
  return (
    <div className="plan-gantt">
      <div className="gantt-zoom">
        <button type="button" className="icon-button" aria-label="Alejar" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z / 1.6))}>
          −
        </button>
        <span className="small-text">
          {describeTiming(min, max)} · desliza para ver más
        </span>
        <button type="button" className="icon-button" aria-label="Acercar" disabled={zoom >= 8} onClick={() => setZoom((z) => Math.min(8, z * 1.6))}>
          +
        </button>
      </div>
      <div className="gantt-scroll" ref={box}>
        <div className="gantt-canvas" style={{ width: lane }}>
          {grid.map((d) => (
            <span key={d} className={`gantt-grid${d === 0 ? " zero" : ""}`} style={{ left: x(d) }}>
              <em>{axisLabel(d, step)}</em>
            </span>
          ))}
          {min <= 0 && max >= 0 && !grid.includes(0) && (
            <span className="gantt-grid zero" style={{ left: x(0) }}>
              <em>Siembra</em>
            </span>
          )}
          {activities.map((a) => {
            const end = a.endDay ?? a.day;
            const single = a.endDay == null || a.endDay === a.day;
            const left = x(a.day);
            const barWidth = Math.max(10, x(end) - left);
            const labelRight = left + (single ? 10 : barWidth) + 6 < lane - 90;
            return (
              <button
                type="button"
                key={a.id}
                className={`gantt-row phase-${a.phase}`}
                onClick={() => onOpen(a)}
                aria-label={`${a.name}: ${describeTiming(a.day, a.endDay)}`}
              >
                {single ? (
                  <span className="gantt-dot" style={{ left }} />
                ) : (
                  <span className="gantt-bar" style={{ left, width: barWidth }} />
                )}
                <span
                  className="gantt-label"
                  style={labelRight ? { left: left + (single ? 10 : barWidth) + 6 } : { right: lane - left + 6 }}
                >
                  {a.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="small-text">Punto: un día · Barra: ventana de días. Toca una labor para verla.</p>
    </div>
  );
}
