import { describe, expect, it } from "vitest";
import { addDays, generateScheduleDate, situation, theoreticalPlants } from "./schedule";
import type { PlannedActivity } from "./types";

const activity: PlannedActivity = {
  id: "1",
  code: "A-1",
  name: "Drench",
  originalDate: "2026-06-25",
  scheduledDate: "2026-06-25",
  windowMinDays: 5,
  windowMaxDays: 5,
  mandatory: true,
};

describe("motor de planificación", () => {
  it("admite momentos anteriores a siembra", () => {
    expect(generateScheduleDate("2026-05-24", -35)).toBe("2026-04-19");
  });
  it("calcula sin errores de zona horaria", () => {
    expect(addDays("2026-05-24", 32)).toBe("2026-06-25");
  });
  it("solo atrasa después de terminar la ventana", () => {
    expect(situation(activity, new Date("2026-06-30T20:00:00Z"))).toBe("en_ventana");
    expect(situation(activity, new Date("2026-07-01T20:00:00Z"))).toBe("atrasada");
  });
  it("respeta decisiones humanas", () => {
    expect(situation({ ...activity, decision: "no_requerida" })).toBe("no_requerida");
  });
  it("calcula densidad teórica", () => {
    expect(theoreticalPlants(3000, 1.5, 0.55)).toBe(3636);
  });
});
