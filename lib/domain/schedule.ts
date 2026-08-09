import type { ActivitySituation, PlannedActivity } from "./types";

const DAY = 86_400_000;

export function agriculturalToday(timeZone = "America/Costa_Rica"): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return asUtcDate(`${value.year}-${value.month}-${value.day}`);
}

export function asUtcDate(isoDate: string, endOfDay = false): Date {
  return new Date(`${isoDate}T${endOfDay ? "23:59:59.999" : "12:00:00"}Z`);
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function theoreticalPlants(
  areaM2: number,
  rowDistanceM: number,
  plantDistanceM: number,
): number {
  if (areaM2 <= 0 || rowDistanceM <= 0 || plantDistanceM <= 0) return 0;
  return Math.floor(areaM2 / (rowDistanceM * plantDistanceM));
}

export function situation(
  activity: PlannedActivity,
  today = agriculturalToday(),
): ActivitySituation {
  if (activity.decision === "cancelada") return "cancelada";
  if (activity.decision === "no_requerida") return "no_requerida";
  if (activity.execution?.outcome === "parcial") return "parcial";
  if (activity.execution?.outcome === "completa") return "ejecutada";
  if (activity.execution?.outcome === "no_realizada") return "atrasada";

  const target = asUtcDate(activity.scheduledDate);
  const start = new Date(target.getTime() - activity.windowMinDays * DAY);
  const end = new Date(asUtcDate(activity.scheduledDate, true).getTime() + activity.windowMaxDays * DAY);
  if (activity.conditional) {
    return today >= start ? "pendiente_decision" : "programada";
  }
  if (today > end) return "atrasada";
  if (today >= start) return "en_ventana";
  return "programada";
}

export function windowDates(activity: PlannedActivity) {
  return {
    start: addDays(activity.scheduledDate, -activity.windowMinDays),
    end: addDays(activity.scheduledDate, activity.windowMaxDays),
  };
}

export function daysBetween(fromIso: string, to = agriculturalToday()): number {
  return Math.floor((to.getTime() - asUtcDate(fromIso).getTime()) / DAY);
}

export function generateScheduleDate(
  plantingDate: string,
  dayOffset: number,
): string {
  return addDays(plantingDate, dayOffset);
}
