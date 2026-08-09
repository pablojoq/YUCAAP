import type { PlannedActivity } from "./types";
import { agriculturalToday, situation } from "./schedule";

export function programMetrics(activities: PlannedActivity[], today = agriculturalToday()) {
  const withState = activities.map((activity) => ({
    activity,
    state: situation(activity, today),
  }));
  const dueMandatory = withState.filter(
    ({ activity, state }) =>
      activity.mandatory && ["ejecutada", "parcial", "atrasada"].includes(state),
  );
  const score = dueMandatory.reduce(
    (total, { state }) => total + (state === "ejecutada" ? 1 : state === "parcial" ? 0.5 : 0),
    0,
  );
  return {
    total: activities.length,
    dueMandatory: dueMandatory.length,
    mandatoryCompliance: dueMandatory.length
      ? Math.round((score / dueMandatory.length) * 100)
      : 0,
    dueCompleted: dueMandatory.filter(({ state }) => state === "ejecutada").length,
    duePartial: dueMandatory.filter(({ state }) => state === "parcial").length,
    executed: withState.filter(({ state }) => state === "ejecutada").length,
    partial: withState.filter(({ state }) => state === "parcial").length,
    overdue: withState.filter(({ state }) => state === "atrasada").length,
    inWindow: withState.filter(({ state }) => state === "en_ventana").length,
    upcoming: withState.filter(({ state }) => state === "programada").length,
    pendingDecision: withState.filter(({ state }) => state === "pendiente_decision").length,
    noRequired: withState.filter(({ state }) => state === "no_requerida").length,
    cancelled: withState.filter(({ state }) => state === "cancelada").length,
  };
}

export type ReturnTypeProgramMetrics = ReturnType<typeof programMetrics>;

export function pilotMetrics(activities: PlannedActivity[], today = agriculturalToday()) {
  const executions = activities.flatMap((item) =>
    item.execution ? [item.execution] : [],
  );
  const program = programMetrics(activities, today);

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
    mandatoryCompliance: program.mandatoryCompliance,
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
