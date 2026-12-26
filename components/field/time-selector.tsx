"use client";
// Selector visual de programación relativa a la siembra (rediseño de Planes).
// Día específico o ventana; la escala sólo cambia lo que se ve, nunca los días.
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Phase, PlanActivity } from "@/lib/field/domain";
import {
  clampDay,
  defaultScale,
  describeTiming,
  quickPicks,
  scales,
  type PlanConfig,
} from "@/lib/field/timing";

type Value = { day: number; endDay?: number };

function ticks(min: number, max: number) {
  const span = max - min;
  const step = [1, 2, 5, 7, 10, 15, 30, 60, 90, 120].find((s) => span / s <= 6) ?? 180;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
  if (min <= 0 && max >= 0 && !out.includes(0)) out.push(0);
  return out.sort((a, b) => a - b);
}

export function TimeSelector({
  value,
  onChange,
  phase,
  config,
  activities,
}: {
  value: Value;
  onChange: (v: Value) => void;
  phase: Phase;
  config: PlanConfig;
  activities: Pick<PlanActivity, "day" | "endDay">[];
}) {
  const windowMode = value.endDay != null;
  const list = scales(phase, config, activities);
  const [scaleId, setScaleId] = useState(() => defaultScale(phase, config, value.day, value.endDay, activities).id);
  const scale = list.find((s) => s.id === scaleId) ?? list[list.length - 1];
  const { min, max } = scale;
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef<"start" | "end" | null>(null);
  const pct = (v: number) => ((Math.max(min, Math.min(max, v)) - min) / (max - min || 1)) * 100;
  const end = value.endDay ?? value.day;

  function set(which: "start" | "end", raw: number) {
    const v = clampDay(raw);
    if (!windowMode) return onChange({ day: v });
    if (which === "start") onChange({ day: Math.min(v, end), endDay: Math.max(v, end) });
    else onChange({ day: Math.min(value.day, v), endDay: Math.max(value.day, v) });
  }
  // Escritura exacta: no reordena mientras se escribe; el formulario valida al guardar.
  function setExact(which: "start" | "end", raw: number) {
    const v = clampDay(raw);
    if (!windowMode) return onChange({ day: v });
    onChange(which === "start" ? { day: v, endDay: end } : { day: value.day, endDay: v });
  }
  function fromPointer(e: PointerEvent) {
    const box = track.current!.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    return Math.round(min + ratio * (max - min));
  }
  function onTrackDown(e: PointerEvent<HTMLDivElement>) {
    const v = fromPointer(e);
    const which = windowMode && Math.abs(v - end) < Math.abs(v - value.day) ? "end" : "start";
    dragging.current = which;
    track.current!.setPointerCapture(e.pointerId);
    set(which, v);
  }
  function onTrackMove(e: PointerEvent<HTMLDivElement>) {
    if (dragging.current) set(dragging.current, fromPointer(e));
  }
  function onKey(which: "start" | "end", e: KeyboardEvent) {
    const current = which === "start" ? value.day : end;
    const delta = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -7, PageUp: 7 }[e.key];
    if (delta == null) return;
    e.preventDefault();
    set(which, current + delta);
  }
  const outside = [value.day, end].filter((v) => v < min || v > max);

  const thumb = (which: "start" | "end", v: number) => (
    <span
      role="slider"
      tabIndex={0}
      aria-label={which === "start" ? (windowMode ? "Desde" : "Día") : "Hasta"}
      aria-valuemin={-730}
      aria-valuemax={3650}
      aria-valuenow={v}
      aria-valuetext={describeTiming(v)}
      className={`time-thumb${v < min || v > max ? " is-outside" : ""}`}
      style={{ left: `${pct(v)}%` }}
      onKeyDown={(e) => onKey(which, e)}
    />
  );
  const stepper = (which: "start" | "end", label: string, v: number) => (
    <div className="time-stepper">
      <button type="button" className="icon-button" aria-label={`${label}: un día antes`} onClick={() => set(which, v - 1)}>
        −
      </button>
      <label>
        <span>{label}</span>
        <input
          type="number"
          inputMode="numeric"
          value={v}
          aria-label={`${label} (días desde la siembra)`}
          onChange={(e) => e.target.value !== "" && e.target.value !== "-" && setExact(which, Number(e.target.value))}
        />
      </label>
      <button type="button" className="icon-button" aria-label={`${label}: un día después`} onClick={() => set(which, v + 1)}>
        +
      </button>
    </div>
  );

  return (
    <fieldset className="time-selector">
      <legend>¿Cuándo?</legend>
      <div className="segmented" role="group" aria-label="Tipo de programación">
        <button type="button" aria-pressed={!windowMode} className={!windowMode ? "on" : ""} onClick={() => onChange({ day: value.day })}>
          Día específico
        </button>
        <button
          type="button"
          aria-pressed={windowMode}
          className={windowMode ? "on" : ""}
          onClick={() => !windowMode && onChange({ day: value.day, endDay: clampDay(value.day + 7) })}
        >
          Ventana de días
        </button>
      </div>
      <div className="chip-row" role="group" aria-label="Atajos">
        {quickPicks(phase, config).map((q) => (
          <button
            key={q.label}
            type="button"
            className={`chip${value.day === q.day && value.endDay === q.endDay ? " on" : ""}`}
            onClick={() => {
              onChange({ day: q.day, endDay: q.endDay });
              const fits = q.day >= min && (q.endDay ?? q.day) <= max;
              if (!fits) setScaleId(defaultScale(phase, config, q.day, q.endDay, activities).id);
            }}
          >
            {q.label}
          </button>
        ))}
      </div>
      <p className="time-summary" aria-live="polite">
        {describeTiming(value.day, value.endDay)}
      </p>
      <div
        ref={track}
        className="time-track"
        onPointerDown={onTrackDown}
        onPointerMove={onTrackMove}
        onPointerUp={() => (dragging.current = null)}
        onPointerCancel={() => (dragging.current = null)}
      >
        <div className="time-rail">
          {min < 0 && <span className="time-before" style={{ width: `${pct(Math.min(0, max))}%` }} />}
          {max >= 0 && <span className="time-after" style={{ left: `${pct(Math.max(0, min))}%` }} />}
          {windowMode && (
            <span className="time-range" style={{ left: `${pct(value.day)}%`, width: `${Math.max(0, pct(end) - pct(value.day))}%` }} />
          )}
        </div>
        {min <= 0 && max >= 0 && (
          <span className="time-zero" style={{ left: `${pct(0)}%` }} aria-hidden="true">
            Siembra
          </span>
        )}
        {ticks(min, max).map((t) => (
          <span key={t} className="time-tick" style={{ left: `${pct(t)}%` }} aria-hidden="true">
            {t === 0 ? "" : Math.abs(t)}
          </span>
        ))}
        {thumb("start", value.day)}
        {windowMode && thumb("end", end)}
      </div>
      <div className="time-captions" aria-hidden="true">
        {min < 0 && <span>◂ Días antes de sembrar</span>}
        {max > 0 && <span>Días después de sembrar ▸</span>}
      </div>
      {outside.length > 0 && (
        <p className="time-outside" role="status">
          {outside.map((v) => describeTiming(v)).join(" y ")} {outside.length > 1 ? "quedan" : "queda"} fuera de esta vista.
          La programación no cambia.
        </p>
      )}
      <div className="time-steppers">
        {stepper("start", windowMode ? "Desde" : "Día", value.day)}
        {windowMode && stepper("end", "Hasta", end)}
      </div>
      <div className="chip-row scale-row" role="group" aria-label="Ver en la barra">
        <span className="scale-caption">Mostrar en la barra:</span>
        {list.map((s) => (
          <button key={s.id} type="button" className={`chip${s.id === scale.id ? " on" : ""}`} aria-pressed={s.id === scale.id} onClick={() => setScaleId(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
