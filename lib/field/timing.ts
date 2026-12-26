// Programación relativa a la siembra para el plan base (rediseño de Planes).
// Todo es relativo a D0 (día de siembra). Un "mes" del plan son 30 días.
import type { Phase, PlanActivity } from "./domain";

export type PlanConfig = {
  prepStart: number; // inicio de Preparación (negativo)
  engStart: number; // inicio de Engrosamiento; Vegetativo va de D0 al día anterior
  harvest: number; // cosecha prevista
};
// Decisión del 26 dic 2026: la cosecha varía entre 8 y 13 meses; D+300 por defecto.
export const DEFAULT_CONFIG: PlanConfig = { prepStart: -60, engStart: 151, harvest: 300 };
export const CYCLE_MAX = 390; // 13 meses: horizonte mínimo de «ciclo completo»

export function planConfig(config?: Partial<PlanConfig> | null): PlanConfig {
  const c = { ...DEFAULT_CONFIG, ...(config ?? {}) };
  return {
    prepStart: Math.min(-1, Math.round(c.prepStart)),
    engStart: Math.max(1, Math.round(c.engStart)),
    harvest: Math.max(Math.round(c.engStart) + 1, Math.round(c.harvest)),
  };
}

export function stageRange(phase: Phase, config: PlanConfig): [number, number] {
  if (phase === "preparacion") return [config.prepStart, -1];
  if (phase === "vegetativo") return [0, config.engStart - 1];
  return [config.engStart, config.harvest];
}

export function cycleRange(config: PlanConfig, activities: Pick<PlanActivity, "day" | "endDay">[] = []): [number, number] {
  const days = activities.flatMap((a) => [a.day, a.endDay ?? a.day]);
  return [
    Math.min(config.prepStart, ...days),
    Math.max(config.harvest, CYCLE_MAX, ...days),
  ];
}

const n = (v: number) => Math.abs(v);
const days = (v: number) => `${n(v)} ${n(v) === 1 ? "día" : "días"}`;

// Frase en lenguaje natural para una programación.
export function describeTiming(day: number, endDay?: number | null): string {
  if (endDay == null || endDay === day) {
    if (day === 0) return "El día de la siembra";
    return day < 0 ? `${days(day)} antes de sembrar` : `${days(day)} después de sembrar`;
  }
  const [a, b] = day <= endDay ? [day, endDay] : [endDay, day];
  if (b < 0) return `Entre ${n(a)} y ${days(b)} antes de sembrar`;
  if (a < 0 && b === 0) return `Desde ${days(a)} antes hasta el día de la siembra`;
  if (a < 0) return `Desde ${days(a)} antes hasta ${days(b)} después de sembrar`;
  if (a === 0) return `Desde la siembra hasta el día ${b}`;
  return `Entre el día ${a} y el ${b}`;
}

export type Scale = { id: string; label: string; min: number; max: number };
export function scales(phase: Phase, config: PlanConfig, activities: Pick<PlanActivity, "day" | "endDay">[] = []): Scale[] {
  const [s0, s1] = stageRange(phase, config);
  const [c0, c1] = cycleRange(config, activities);
  return [
    { id: "antes", label: "Antes", min: config.prepStart, max: -1 },
    { id: "alrededor", label: "Alrededor", min: -14, max: 14 },
    { id: "mes1", label: "1 mes", min: 0, max: 30 },
    { id: "d60", label: "60 días", min: 0, max: 60 },
    { id: "m3", label: "3 meses", min: 0, max: 90 },
    { id: "etapa", label: "Etapa", min: s0, max: s1 },
    { id: "ciclo", label: "Ciclo", min: c0, max: c1 },
  ];
}
// La escala sólo decide qué se ve: nunca cambia los días programados.
export function defaultScale(phase: Phase, config: PlanConfig, day: number, endDay?: number | null, activities: Pick<PlanActivity, "day" | "endDay">[] = []): Scale {
  const list = scales(phase, config, activities);
  const hi = endDay ?? day;
  const fits = (s: Scale) => day >= s.min && hi <= s.max;
  const preferred =
    phase === "preparacion" ? ["antes", "alrededor", "etapa"] : phase === "vegetativo" ? ["mes1", "d60", "m3", "etapa"] : ["etapa"];
  for (const id of [...preferred, "ciclo"]) {
    const s = list.find((x) => x.id === id)!;
    if (fits(s)) return s;
  }
  return list.find((x) => x.id === "ciclo")!;
}

export type QuickPick = { label: string; day: number; endDay?: number };
export function quickPicks(phase: Phase, config: PlanConfig): QuickPick[] {
  if (phase === "preparacion")
    return [
      { label: "4 semanas antes", day: -28, endDay: -21 },
      { label: "2 semanas antes", day: -14, endDay: -8 },
      { label: "Última semana", day: -7, endDay: -1 },
      { label: "Día de siembra", day: 0 },
    ];
  if (phase === "vegetativo")
    return [
      { label: "Día de siembra", day: 0 },
      { label: "Primera semana", day: 0, endDay: 7 },
      { label: "Primer mes", day: 0, endDay: 30 },
      { label: "Primeros 3 meses", day: 0, endDay: 90 },
    ];
  return [
    { label: "Inicio de la etapa", day: config.engStart, endDay: config.engStart + 30 },
    { label: "Mes antes de cosechar", day: config.harvest - 30, endDay: config.harvest },
    { label: "Cosecha", day: config.harvest },
  ];
}

// Periodo para agrupar la vista Lista.
export function periodLabel(day: number): string {
  if (day < 0) {
    const weeks = Math.ceil(-day / 7);
    return weeks === 1 ? "Última semana antes de sembrar" : `${weeks} semanas antes de sembrar`;
  }
  if (day === 0) return "Siembra";
  if (day <= 7) return "Primera semana";
  if (day <= 30) return "Primer mes";
  return `Mes ${Math.ceil(day / 30)}`;
}

// Etiqueta corta y sin notación técnica para ejes y marcas ("Día 15", "1 mes", "2 semanas antes").
export function axisLabel(day: number, step: number): string {
  if (day === 0) return "Siembra";
  const a = Math.abs(day);
  const months = step >= 30 && a % 30 === 0 ? a / 30 : null;
  const weeks = step % 7 === 0 && a % 7 === 0 ? a / 7 : null;
  if (day > 0) return months ? `${months} ${months === 1 ? "mes" : "meses"}` : `Día ${a}`;
  if (months) return `${months} ${months === 1 ? "mes" : "meses"} antes`;
  if (weeks) return `${weeks} sem. antes`;
  return `${a} días antes`;
}
// "Se considera a tiempo…" para una labor de un día con margen antes/después.
export function marginSentence(day: number, before: number, after: number): string {
  if (!before && !after) return `Se considera a tiempo sólo ese día; desde el día siguiente aparece como atrasada.`;
  const phrase = describeTiming(day - before, day + after);
  return `Se considera a tiempo: ${phrase.charAt(0).toLowerCase()}${phrase.slice(1)}. Después aparece como atrasada.`;
}
export function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function clampDay(value: number) {
  return Math.max(-730, Math.min(3650, Math.round(value)));
}
