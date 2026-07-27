import type { ActivitySituation, PlannedActivity } from "./types";

const DAY = 86_400_000;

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
  today = new Date(),
): ActivitySituation {
  if (activity.decision === "cancelada") return "cancelada";
  if (activity.decision === "no_requerida") return "no_requerida";
  if (activity.execution?.outcome === "parcial") return "parcial";
  if (activity.execution?.outcome === "completa") return "ejecutada";
  if (activity.execution?.outcome === "no_realizada") return "atrasada";
  if (activity.conditional) return "programada";

  const target = new Date(`${activity.scheduledDate}T23:59:59Z`);
  const start = new Date(target.getTime() - activity.windowMinDays * DAY);
  const end = new Date(target.getTime() + activity.windowMaxDays * DAY);
  if (today > end) return "atrasada";
  if (today >= start) return "en_ventana";
  return "programada";
}

export function generateScheduleDate(
  plantingDate: string,
  dayOffset: number,
): string {
  return addDays(plantingDate, dayOffset);
}
