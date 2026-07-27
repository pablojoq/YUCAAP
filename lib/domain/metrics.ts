import type { PlannedActivity } from "./types";
import { situation } from "./schedule";

export function pilotMetrics(activities: PlannedActivity[]) {
  const executions = activities.flatMap((item) =>
    item.execution ? [item.execution] : [],
  );
  const eligibleMandatory = activities.filter(
    (item) =>
      item.mandatory &&
      !["cancelada", "no_requerida", "programada"].includes(situation(item)),
  );
  const mandatoryScore = eligibleMandatory.reduce((score, item) => {
    const state = situation(item);
    return score + (state === "ejecutada" ? 1 : state === "parcial" ? 0.5 : 0);
  }, 0);

  const direct = executions.filter((item) => item.direct).length;
  const timely = executions.filter(
    (item) =>
      new Date(item.registeredAt).getTime() -
        new Date(`${item.date}T00:00:00`).getTime() <=
      86_400_000,
  ).length;
  const durations = executions
    .map((item) => item.durationSeconds)
    .sort((a, b) => a - b);
  const middle = Math.floor(durations.length / 2);
  const median =
    durations.length === 0
      ? 0
      : durations.length % 2
        ? durations[middle]
        : (durations[middle - 1] + durations[middle]) / 2;

  return {
    mandatoryCompliance: eligibleMandatory.length
      ? Math.round((mandatoryScore / eligibleMandatory.length) * 100)
      : 0,
    directRate: executions.length
      ? Math.round((direct / executions.length) * 100)
      : 0,
    timelyRate: executions.length
      ? Math.round((timely / executions.length) * 100)
      : 0,
    medianSeconds: median,
    incomplete: executions.filter((item) => !item.complete).length,
  };
}
