import { describe, expect, it } from "vitest";
import {
  activitySchema,
  applyCommand,
  assignPlan,
  clonePlan,
  dateDifference,
  fieldState,
  plantingImpact,
  plannedQuantity,
  sortedActivities,
  tankDoses,
  type Plan,
  type Workspace,
} from "./domain";
const activity = (day: number, name = `Labor ${day}`) =>
  activitySchema.parse({
    id: crypto.randomUUID(),
    name,
    phase: day <= 0 ? "preparacion" : "vegetativo",
    day,
  });
const plan: Plan = {
  id: crypto.randomUUID(),
  familyId: crypto.randomUUID(),
  name: "Plan Pablo Test",
  version: 1,
  activities: [
    activity(-30, "Rastra"),
    activity(0, "Siembra"),
    activity(20, "Atomizo 1"),
  ],
};
const workspace = (): Workspace => ({
  actorId: "test",
  organizationId: "test",
  owner: true,
  demo: true,
  plans: [structuredClone(plan)],
  lots: [],
  products: [],
  loadedAt: "",
});
describe("Plan → Lote → Ejecución", () => {
  it("calcula D-30, D0 y D+20 del escenario solicitado", () => {
    const lot = assignPlan(plan, {
      name: "Lote Test",
      variety: "Valencia",
      areaHa: 0.3,
      plantingDate: "2026-05-24",
    });
    expect(lot.activities.map((a) => a.date)).toEqual([
      "2026-04-24",
      "2026-05-24",
      "2026-06-13",
    ]);
  });
  it("calcula ambas fechas de una ventana D+150 a D+180", () => {
    const lot = assignPlan(
      { ...plan, activities: [{ ...activity(150), endDay: 180 }] },
      {
        name: "Lote",
        variety: "Valencia",
        areaHa: 0.3,
        plantingDate: "2026-05-24",
      },
    );
    expect(lot.activities[0]).toMatchObject({
      date: "2026-10-21",
      endDate: "2026-11-20",
    });
  });
  it("ordena automáticamente sin mutar la lista original", () => {
    const input = [activity(32), activity(-10), activity(0)];
    expect(sortedActivities(input).map((a) => a.day)).toEqual([-10, 0, 32]);
    expect(input[0].day).toBe(32);
  });
  it("copiar no modifica el original ni comparte recetas", () => {
    const copy = clonePlan(plan, "Copia");
    copy.activities[0].name = "Otra";
    expect(plan.activities[0].name).toBe("Rastra");
    expect(copy.id).not.toBe(plan.id);
    expect(copy.activities[0].id).not.toBe(plan.activities[0].id);
  });
  it("una nueva versión deja intacto el lote ya asignado", () => {
    const state = workspace();
    state.lots.push(
      assignPlan(plan, {
        name: "Lote",
        variety: "Valencia",
        areaHa: 0.3,
        plantingDate: "2026-05-24",
      }),
    );
    const next = applyCommand(state, {
      type: "savePlan",
      clientId: crypto.randomUUID(),
      sourceId: plan.id,
      familyId: plan.familyId,
      name: plan.name,
      activities: [activity(25, "Reemplazo")],
    });
    expect(next.plans.at(-1)?.version).toBe(2);
    expect(next.lots[0].activities[2].day).toBe(20);
    expect(next.lots[0].planVersion).toBe(1);
  });
  it("cambiar siembra mueve futuras sin tocar fechas originales ni ejecuciones", () => {
    const lot = assignPlan(plan, {
      name: "Lote",
      variety: "Valencia",
      areaHa: 0.3,
      plantingDate: "2027-05-24",
    });
    lot.activities[0].executions.push({
      id: "ex",
      date: "2027-04-24",
      outcome: "completa",
      note: "",
      inputs: [],
    });
    const result = plantingImpact(lot, "2027-05-26", "2027-04-20");
    expect(result.lot.activities[0].date).toBe("2027-04-24");
    expect(result.lot.activities[0].executions[0].date).toBe("2027-04-24");
    expect(result.lot.activities[2].date).toBe("2027-06-15");
    expect(result.lot.activities[2].originalDate).toBe("2027-06-13");
  });
  it("conserva plan 13 junio y real 15 junio: +2 días; reintento idempotente", () => {
    const state = workspace();
    const lot = assignPlan(plan, {
      name: "Lote",
      variety: "Valencia",
      areaHa: 0.3,
      plantingDate: "2026-05-24",
    });
    state.lots.push(lot);
    const command = {
      type: "execute" as const,
      clientId: crypto.randomUUID(),
      lotId: lot.id,
      activityId: lot.activities[2].id,
      execution: {
        id: crypto.randomUUID(),
        date: "2026-06-15",
        outcome: "completa" as const,
        note: "",
        inputs: [],
      },
    };
    const next = applyCommand(applyCommand(state, command), command);
    const actual = next.lots[0].activities[2];
    expect(actual.date).toBe("2026-06-13");
    expect(dateDifference(actual.originalDate, actual.executions[0].date)).toBe(
      2,
    );
    expect(actual.executions).toHaveLength(1);
  });
  it("actividad adicional pertenece solo al lote", () => {
    const state = workspace();
    state.lots.push(
      assignPlan(plan, {
        name: "Lote",
        variety: "Valencia",
        areaHa: 0.3,
        plantingDate: "2026-05-24",
      }),
    );
    const next = applyCommand(state, {
      type: "extra",
      clientId: crypto.randomUUID(),
      lotId: state.lots[0].id,
      activity: activity(22, "Aplicación correctiva"),
      execution: {
        id: crypto.randomUUID(),
        date: "2026-06-15",
        outcome: "completa",
        note: "",
        inputs: [],
      },
    });
    expect(next.lots[0].activities.at(-1)?.extra).toBe(true);
    expect(next.plans[0].activities).toHaveLength(3);
  });
  it("retirar producto lo oculta y conserva la ejecución", () => {
    const state = workspace();
    const p = {
      id: crypto.randomUUID(),
      name: "Mirador",
      ingredient: "Azoxystrobin",
      category: "Insumo",
      unit: "cc",
      active: true,
    };
    state.products.push(p);
    const lot = assignPlan(plan, {
      name: "Lote",
      variety: "Valencia",
      areaHa: 0.3,
      plantingDate: "2026-05-24",
    });
    lot.activities[2].executions.push({
      id: "ex",
      date: "2026-06-15",
      outcome: "completa",
      note: "",
      inputs: [{ productId: p.id, amount: 60, unit: "cc", applied: true }],
    });
    state.lots.push(lot);
    const next = applyCommand(state, {
      type: "product",
      clientId: crypto.randomUUID(),
      product: { ...p, active: false },
    });
    expect(next.products.filter((p) => p.active)).toHaveLength(0);
    expect(next.lots[0].activities[2].executions[0].inputs[0].productId).toBe(
      p.id,
    );
  });
  it("determina atraso, hoy y realizada sin almacenar estados derivados", () => {
    const lot = assignPlan(plan, {
      name: "Lote",
      variety: "Valencia",
      areaHa: 0.3,
      plantingDate: "2026-05-24",
    });
    expect(fieldState(lot.activities[2], "2026-06-13")).toBe("hoy");
    expect(fieldState(lot.activities[2], "2026-06-15")).toBe("atrasada");
  });
});
describe("calculadora de estañones", () => {
  it("no inventa una cantidad total por planta cuando el lote no tiene población", () => {
    const lot = assignPlan(plan, {
      name: "Lote",
      variety: "Valencia",
      areaHa: 0.3,
      plantingDate: "2026-05-24",
    });
    expect(
      plannedQuantity(
        { productId: "p", dose: 12, unit: "g/planta", basis: "planta" },
        plan.activities[2],
        lot,
      ),
    ).toBeNull();
  });
  it("200 cc/ha → 200 o 100 cc por 200 L", () => {
    expect(tankDoses(200, "cc/ha")).toEqual({
      capacityL: 200,
      unit: "cc",
      one: 200,
      two: 100,
    });
  });
  it("2 L/ha → 2 o 1 L por 200 L", () => {
    expect(tankDoses(2, "L/ha")).toEqual({
      capacityL: 200,
      unit: "L",
      one: 2,
      two: 1,
    });
  });
  it("D3: el miembro registra labores pero no planifica", () => {
    const state = { ...workspace(), owner: false };
    const lot = assignPlan(plan, {
      name: "Lote",
      variety: "Valencia",
      areaHa: 0.3,
      plantingDate: "2026-05-24",
    });
    state.lots.push(lot);
    const executed = applyCommand(state, {
      type: "execute",
      clientId: crypto.randomUUID(),
      lotId: lot.id,
      activityId: lot.activities[2].id,
      execution: {
        id: crypto.randomUUID(),
        date: "2026-06-15",
        outcome: "completa",
        note: "",
        inputs: [],
      },
    });
    expect(executed.lots[0].activities[2].executions).toHaveLength(1);
    expect(() =>
      applyCommand(state, {
        type: "decision",
        clientId: crypto.randomUUID(),
        lotId: lot.id,
        activityId: lot.activities[1].id,
        reason: "Monitoreo sin plaga",
      }),
    ).toThrow("administrador");
    expect(() =>
      applyCommand(state, {
        type: "savePlan",
        clientId: crypto.randomUUID(),
        sourceId: null,
        familyId: crypto.randomUUID(),
        name: "Otro plan",
        activities: plan.activities,
      }),
    ).toThrow("administrador");
  });
  it("no mezcla unidades ni convierte g/planta a tanque", () => {
    expect(tankDoses(12, "g/planta")).toBeNull();
    expect(tankDoses(NaN, "L/ha")).toBeNull();
  });
});
