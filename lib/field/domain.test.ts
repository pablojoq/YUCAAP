import { describe, expect, it } from "vitest";
import {
  keepsHistory,
  newerPlanFor,
  planSync,
  activitySchema,
  adoptionMetrics,
  applyCommand,
  canAnnul,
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
import { demoWorkspace } from "./demo";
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
  planner: true,
  demo: true,
  plans: [structuredClone(plan)],
  lots: [],
  products: [],
  members: [],
  archivedLots: [],
  archivedPlans: [],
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
    const state = { ...workspace(), owner: false, planner: false };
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
  describe("0006 · gestión y medición", () => {
    const setup = () => {
      const state = workspace();
      const lot = assignPlan(plan, {
        name: "Lote",
        variety: "Valencia",
        areaHa: 0.3,
        plantingDate: "2026-05-24",
      });
      state.lots.push(lot);
      return { state, lot };
    };
    const id = () => crypto.randomUUID();
    it("archiva y restaura lotes y planes en la demostración", () => {
      const { state, lot } = setup();
      let next = applyCommand(state, { type: "archiveLot", clientId: id(), lotId: lot.id, reason: "Fin de ciclo" });
      expect(next.lots).toHaveLength(0);
      expect(next.archivedLots[0]).toMatchObject({ id: lot.id, reason: "Fin de ciclo" });
      next = applyCommand(next, { type: "restoreLot", clientId: id(), lotId: lot.id });
      expect(next.lots[0].id).toBe(lot.id);
      next = applyCommand(next, { type: "archivePlan", clientId: id(), familyId: plan.familyId, reason: "Viejo" });
      expect(next.plans).toHaveLength(0);
      next = applyCommand(next, { type: "restorePlan", clientId: id(), familyId: plan.familyId });
      expect(next.plans[0].id).toBe(plan.id);
    });
    it("edita el lote, reprograma, revierte y quita adicionales", () => {
      const { state, lot } = setup();
      let next = applyCommand(state, { type: "editLot", clientId: id(), lotId: lot.id, name: "Norte", variety: "Señorita", areaHa: 0.5 });
      expect(next.lots[0]).toMatchObject({ name: "Norte", variety: "Señorita", areaHa: 0.5 });
      const target = next.lots[0].activities[2];
      next = applyCommand(next, { type: "reschedule", clientId: id(), lotId: lot.id, activityId: target.id, date: "2026-06-20", expectedDate: target.date, reason: "Lluvia" });
      const moved = next.lots[0].activities[2];
      expect(moved.date).toBe("2026-06-20");
      expect(moved.originalDate).toBe("2026-06-13");
      expect(() =>
        applyCommand(next, { type: "reschedule", clientId: id(), lotId: lot.id, activityId: target.id, date: "2026-06-25", expectedDate: "2026-06-13", reason: "x2" }),
      ).toThrow("cambió");
      next = applyCommand(next, { type: "decision", clientId: id(), lotId: lot.id, activityId: target.id, reason: "Sin plaga" });
      next = applyCommand(next, { type: "undoDecision", clientId: id(), lotId: lot.id, activityId: target.id });
      expect(next.lots[0].activities[2].decision).toBe("ninguna");
      const extra = id();
      next = applyCommand(next, { type: "extra", clientId: extra, lotId: lot.id, activity: activity(40, "Riego"), execution: { id: id(), date: "2026-07-01", outcome: "completa", note: "", inputs: [] } });
      expect(() => applyCommand(next, { type: "removeExtra", clientId: id(), lotId: lot.id, activityId: target.id, reason: "No" })).toThrow("adicionales");
      next = applyCommand(next, { type: "removeExtra", clientId: id(), lotId: lot.id, activityId: extra, reason: "Duplicada" });
      expect(next.lots[0].activities.some((a) => a.id === extra)).toBe(false);
    });
    it("el miembro anula sólo lo suyo durante 24 horas", () => {
      const now = Date.parse("2026-06-15T12:00:00Z");
      const member = { ...workspace(), owner: false, actorId: "andrey" };
      const mine = { id: "e1", date: "2026-06-15", outcome: "completa" as const, note: "", inputs: [], registeredBy: "andrey", registeredAt: "2026-06-15T08:00:00Z" };
      expect(canAnnul(member, mine, now)).toBe(true);
      expect(canAnnul(member, { ...mine, registeredAt: "2026-06-14T10:00:00Z" }, now)).toBe(false);
      expect(canAnnul(member, { ...mine, registeredBy: "pablo" }, now)).toBe(false);
      expect(canAnnul({ ...member, owner: true }, { ...mine, registeredBy: "pablo", registeredAt: "2026-01-01T00:00:00Z" }, now)).toBe(true);
    });
    it("anular el único registro de una adicional la quita", () => {
      const { state, lot } = setup();
      const extra = id(), execution = id();
      let next = applyCommand(state, { type: "extra", clientId: extra, lotId: lot.id, activity: activity(40, "Riego"), execution: { id: execution, date: "2026-07-01", outcome: "completa", note: "", inputs: [] } });
      next = applyCommand(next, { type: "annul", clientId: id(), lotId: lot.id, activityId: extra, executionId: execution, reason: "Error" });
      expect(next.lots[0].activities.some((a) => a.id === extra)).toBe(false);
    });
    it("calcula adopción: directos, a tiempo, mediana y sin registrar", () => {
      const { state, lot } = setup();
      const base = { outcome: "completa" as const, note: "", inputs: [] };
      lot.activities[0].executions.push({ ...base, id: "a", date: "2026-06-10", registeredAt: "2026-06-10T15:00:00Z", capturedAt: "2026-06-10T14:00:00Z", durationSec: 40 });
      lot.activities[1].executions.push({ ...base, id: "b", date: "2026-06-10", registeredAt: "2026-06-13T15:00:00Z", indirect: true, durationSec: 80 });
      lot.activities[2].executions.push({ ...base, id: "c", date: "2026-06-12", registeredAt: "2026-06-12T09:00:00Z", capturedAt: "2026-06-11T22:00:00Z", durationSec: 60 });
      const m = adoptionMetrics(state, "2026-06-20");
      expect(m).toMatchObject({ total: 3, directPct: 67, onTimePct: 67, medianSec: 60, measured: 3, notRecorded: 0 });
      const late = setup();
      expect(adoptionMetrics(late.state, "2026-08-30").notRecorded).toBe(3);
    });
  });
  it("0007: el técnico planifica pero no administra lotes", () => {
    const state = { ...workspace(), owner: false, planner: true };
    const saved = applyCommand(state, {
      type: "savePlan",
      clientId: crypto.randomUUID(),
      sourceId: null,
      familyId: crypto.randomUUID(),
      name: "Plan técnico",
      activities: plan.activities,
    });
    expect(saved.plans).toHaveLength(2);
    expect(() =>
      applyCommand(state, {
        type: "createLot",
        clientId: crypto.randomUUID(),
        name: "Lote",
        variety: "Valencia",
        areaHa: 1,
        plantingDate: "2026-05-24",
        planId: plan.id,
      }),
    ).toThrow("administrador");
  });
});

describe("corregir registros (0009)", () => {
  it("cambia fecha, resultado y quién, y marca la corrección", () => {
    let ws = demoWorkspace();
    const lot = ws.lots[0];
    const activity = lot.activities.find((a) => a.executions.length)!;
    const saved = activity.executions[0];
    ws = applyCommand(ws, {
      type: "correct", clientId: crypto.randomUUID(), lotId: lot.id, activityId: activity.id,
      execution: { ...saved, date: "2026-01-02", outcome: "parcial", responsibleId: null, reportedBy: "Ramón" },
      reason: "fecha equivocada",
    });
    const fixed = ws.lots[0].activities.find((a) => a.id === activity.id)!.executions[0];
    expect(fixed.date).toBe("2026-01-02");
    expect(fixed.outcome).toBe("parcial");
    expect(fixed.reportedBy).toBe("Ramón");
    expect(fixed.correctedAt).toBeTruthy();
  });
  it("no acepta fechas futuras ni registros ajenos viejos", () => {
    const ws = demoWorkspace();
    const lot = ws.lots[0];
    const activity = lot.activities.find((a) => a.executions.length)!;
    const saved = activity.executions[0];
    expect(() => applyCommand(ws, { type: "correct", clientId: crypto.randomUUID(), lotId: lot.id, activityId: activity.id,
      execution: { ...saved, date: "2999-01-01" } })).toThrow(/futura/);
    const member = { ...ws, owner: false, planner: false };
    const old = { ...saved, registeredBy: "otra", registeredAt: "2020-01-01T00:00:00Z" };
    member.lots = structuredClone(ws.lots);
    member.lots[0].activities.find((a) => a.id === activity.id)!.executions[0] = old;
    expect(() => applyCommand(member, { type: "correct", clientId: crypto.randomUUID(), lotId: lot.id, activityId: activity.id,
      execution: { ...old, outcome: "parcial" } })).toThrow(/24 horas/);
  });
});
describe("0011 · actualizar un lote al plan nuevo", () => {
  it("conserva lo registrado y lo decidido, cambia lo pendiente y no duplica", () => {
    let state = demoWorkspace();
    const lot = state.lots[0];
    const plan = state.plans.find((p) => p.id === lot.planId)!;
    const fresh = lot.activities.filter((a) => !keepsHistory(a));
    const names0 = new Set(lot.activities.map((a) => a.name));
    const [first, second, third] = fresh.filter((a) => names0.has(a.name));
    state = applyCommand(state, {
      type: "execute",
      clientId: crypto.randomUUID(),
      lotId: lot.id,
      activityId: first.id,
      execution: { id: crypto.randomUUID(), date: lot.plantingDate, outcome: "completa", note: "", inputs: [] },
    });
    state = applyCommand(state, {
      type: "decision",
      clientId: crypto.randomUUID(),
      lotId: lot.id,
      activityId: second.id,
      reason: "No hizo falta",
    });
    const kept = state.lots[0].activities.filter(keepsHistory).map((a) => a.id);
    // Plan nuevo: sin la tercera labor y con una labor nueva.
    const activities = plan.activities
      .filter((a) => a.name !== third.name)
      .concat({ ...plan.activities[0], id: crypto.randomUUID(), name: "Labor nueva", day: 40, endDay: undefined, dependsOn: null });
    state = applyCommand(state, {
      type: "savePlan",
      clientId: crypto.randomUUID(),
      sourceId: plan.id,
      familyId: plan.familyId,
      name: "Plan nuevo",
      activities,
    });
    const newer = newerPlanFor(state.lots[0], state.plans)!;
    expect(newer.name).toBe("Plan nuevo");
    const preview = planSync(state.lots[0], newer);
    expect(preview.kept.map((a) => a.id).sort()).toEqual([...kept].sort());
    state = applyCommand(state, { type: "syncLotPlan", clientId: crypto.randomUUID(), lotId: lot.id, planId: newer.id });
    const after = state.lots[0];
    expect(after.planName).toBe("Plan nuevo");
    expect(newerPlanFor(after, state.plans)).toBeUndefined();
    for (const id of kept) expect(after.activities.some((a) => a.id === id)).toBe(true);
    expect(after.activities.some((a) => a.name === "Labor nueva")).toBe(true);
    expect(after.activities.some((a) => a.name === third.name && !keepsHistory(a))).toBe(false);
    const names = after.activities.map((a) => a.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
});
