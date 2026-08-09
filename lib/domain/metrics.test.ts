import { describe, expect, it } from "vitest";
import { pilotMetrics, programMetrics } from "./metrics";
import type { PlannedActivity } from "./types";

const base = {
  originalDate: "2026-01-01",
  scheduledDate: "2026-01-01",
  windowMinDays: 0,
  windowMaxDays: 0,
  mandatory: true,
} satisfies Partial<PlannedActivity>;

describe("métricas del piloto", () => {
  it("cuenta parciales como 0,5 y omisiones técnicas fuera del denominador", () => {
    const activities: PlannedActivity[] = [
      { ...base, id: "1", code: "1", name: "Uno", execution: { date: "2026-01-01", outcome: "completa", registeredAt: "2026-01-01T10:00:00Z", direct: true, durationSeconds: 60, complete: true } } as PlannedActivity,
      { ...base, id: "2", code: "2", name: "Dos", execution: { date: "2026-01-01", outcome: "parcial", registeredAt: "2026-01-03T10:00:00Z", direct: false, durationSeconds: 120, complete: false } } as PlannedActivity,
      { ...base, id: "3", code: "3", name: "Tres", decision: "no_requerida" } as PlannedActivity,
    ];
    expect(pilotMetrics(activities, new Date("2026-02-01T12:00:00Z"))).toMatchObject({
      mandatoryCompliance: 75,
      directRate: 50,
      timelyRate: 50,
      medianSeconds: 90,
      incomplete: 1,
    });
    expect(programMetrics(activities, new Date("2026-02-01T12:00:00Z"))).toMatchObject({
      dueMandatory: 2,
      dueCompleted: 1,
      duePartial: 1,
    });
  });

  it("no penaliza actividades futuras ni condicionales pendientes de decisión", () => {
    const activities: PlannedActivity[] = [
      { ...base, id: "1", code: "1", name: "Vencida" } as PlannedActivity,
      { ...base, id: "2", code: "2", name: "Futura", scheduledDate: "2026-03-01" } as PlannedActivity,
      { ...base, id: "3", code: "3", name: "Condicional", conditional: true } as PlannedActivity,
    ];
    expect(programMetrics(activities, new Date("2026-02-01T12:00:00Z"))).toMatchObject({
      dueMandatory: 1,
      overdue: 1,
      upcoming: 1,
      pendingDecision: 1,
      mandatoryCompliance: 0,
    });
  });
});
