import { z } from "zod";
import { addDays, agriculturalToday, daysBetween } from "@/lib/domain/schedule";
import { calculatePlannedQuantity } from "@/lib/domain/recipe";

export const phases = ["preparacion", "vegetativo", "engrosamiento"] as const;
export type Phase = (typeof phases)[number];
export const phaseNames: Record<Phase, string> = {
  preparacion: "Preparación",
  vegetativo: "Vegetativo",
  engrosamiento: "Engrosamiento",
};
export const todayISO = () => agriculturalToday().toISOString().slice(0, 10);
export const ddsLabel = (dds: number) =>
  dds === 0 ? "D0" : `D${dds > 0 ? "+" : ""}${dds}`;
export function phaseFor(day: number, previous = ""): Phase {
  if (/prepar|terreno/i.test(previous) || day <= 0) return "preparacion";
  return day >= 90 || /engrosa|cosecha/i.test(previous)
    ? "engrosamiento"
    : "vegetativo";
}
export const doseUnits = [
  "cc/ha",
  "ml/ha",
  "L/ha",
  "g/ha",
  "kg/ha",
  "g/planta",
  "unidad/planta",
  "L/200L",
  "g/200L",
  "kg/3000m²",
] as const;
export const inputSchema = z.object({
  productId: z.string().min(1),
  dose: z.number().nonnegative().max(1e8),
  unit: z.string().min(1).max(40),
  basis: z
    .enum(["superficie", "planta", "concentracion_mezcla", "tanque", "total"])
    .default("superficie"),
});
export const activitySchema = z
  .object({
    id: z.string().min(1),
    code: z.string().max(40).default(""),
    name: z.string().trim().min(2).max(160),
    phase: z.enum(phases),
    day: z.number().int().min(-730).max(3650),
    endDay: z.number().int().min(-730).max(3650).optional(),
    before: z.number().int().nonnegative().default(0),
    after: z.number().int().nonnegative().default(0),
    description: z.string().trim().max(500).default(""),
    inputs: z.array(inputSchema).max(30).default([]),
    kind: z
      .enum(["dias_siembra", "dependiente", "condicional", "monitoreo"])
      .default("dias_siembra"),
    dependsOn: z.string().nullable().optional(),
    mandatory: z.boolean().default(true),
    solutionL: z.number().nonnegative().nullable().optional(),
    solutionUnit: z.string().nullable().optional(),
  })
  .refine(
    (a) => a.endDay == null || a.endDay >= a.day,
    "La ventana debe terminar después de comenzar.",
  );
export type PlanActivity = z.infer<typeof activitySchema>;
export type PlanInput = z.infer<typeof inputSchema>;
export type Plan = {
  id: string;
  familyId: string;
  version: number;
  name: string;
  activities: PlanActivity[];
};
export type Product = {
  id: string;
  name: string;
  ingredient: string;
  category: string;
  unit: string;
  dose?: number;
  doseUnit?: string;
  active: boolean;
};
export type ActualInput = {
  productId: string;
  amount?: number;
  unit: string;
  applied: boolean;
  reason?: string;
};
export type Execution = {
  id: string;
  date: string;
  outcome: "completa" | "parcial" | "no_realizada";
  note: string;
  inputs: ActualInput[];
};
export type LotActivity = PlanActivity & {
  originalDate: string;
  date: string;
  endDate: string;
  extra: boolean;
  decision: "ninguna" | "no_requerida" | "cancelada";
  executions: Execution[];
};
export type Lot = {
  id: string;
  name: string;
  variety: string;
  areaHa: number;
  plantingDate: string;
  planId?: string;
  planName: string;
  planVersion: number;
  plants: number;
  activities: LotActivity[];
};
export type Workspace = {
  actorId: string;
  organizationId: string;
  owner: boolean;
  demo: boolean;
  plans: Plan[];
  lots: Lot[];
  products: Product[];
  loadedAt: string;
};

const uuid = () => crypto.randomUUID();
export function clonePlan(source: Plan, name: string): Plan {
  const mapping = new Map(source.activities.map((a) => [a.id, uuid()]));
  const id = uuid();
  return {
    id,
    familyId: id,
    version: 1,
    name,
    activities: source.activities.map((a) => ({
      ...structuredClone(a),
      id: mapping.get(a.id)!,
      dependsOn: a.dependsOn ? mapping.get(a.dependsOn) : null,
    })),
  };
}
export function sortedActivities<T extends PlanActivity>(activities: T[]): T[] {
  return [...activities].sort(
    (a, b) => a.day - b.day || a.name.localeCompare(b.name, "es"),
  );
}
export function assignPlan(
  plan: Plan,
  input: {
    id?: string;
    name: string;
    variety: string;
    areaHa: number;
    plantingDate: string;
  },
): Lot {
  const mapping = new Map(plan.activities.map((a) => [a.id, uuid()]));
  return {
    ...input,
    id: input.id ?? uuid(),
    planId: plan.id,
    planName: plan.name,
    planVersion: plan.version,
    plants: 0,
    activities: sortedActivities(plan.activities).map((a) => ({
      ...structuredClone(a),
      id: mapping.get(a.id)!,
      dependsOn: a.dependsOn ? (mapping.get(a.dependsOn) ?? null) : null,
      originalDate: addDays(input.plantingDate, a.day),
      date: addDays(input.plantingDate, a.day),
      endDate: addDays(input.plantingDate, a.endDay ?? a.day + a.after),
      extra: false,
      decision: "ninguna",
      executions: [],
    })),
  };
}
export function latestExecution(a: LotActivity): Execution | undefined {
  return a.executions.at(-1);
}
export function fieldState(a: LotActivity, today = todayISO()) {
  if (a.decision === "no_requerida" || a.decision === "cancelada")
    return "no_requerida";
  const execution = latestExecution(a);
  if (execution?.outcome === "completa") return "realizada";
  if (execution?.outcome === "parcial") return "parcial";
  if (a.endDate < today) return "atrasada";
  if (a.date === today) return "hoy";
  if (a.date <= addDays(today, 7)) return "proxima";
  return "pendiente";
}
export function plantingImpact(lot: Lot, date: string, today = todayISO()) {
  if (lot.plantingDate < today)
    throw new Error(
      "La siembra ya pasó. Su cambio requiere una revisión del historial.",
    );
  const moved: string[] = [];
  const activities = lot.activities.map((a) => {
    if (
      a.extra ||
      a.executions.length ||
      a.date < today ||
      a.decision !== "ninguna"
    )
      return structuredClone(a);
    moved.push(a.id);
    return {
      ...structuredClone(a),
      date: addDays(date, a.day),
      endDate: addDays(date, a.endDay ?? a.day + a.after),
    };
  });
  return { lot: { ...lot, plantingDate: date, activities }, moved };
}
export function tankDoses(dose: number, unit: string) {
  const match = unit.match(/^(cc|ml|L|g|kg)\/ha$/);
  if (!Number.isFinite(dose) || dose < 0 || !match) return null;
  return { capacityL: 200, unit: match[1], one: dose, two: dose / 2 };
}
export function plannedQuantity(
  input: PlanInput,
  activity: PlanActivity,
  lot: Lot,
) {
  if (input.basis === "planta" && lot.plants <= 0) return null;
  const solution =
    activity.solutionL == null
      ? null
      : activity.solutionUnit?.toLowerCase() === "l/ha"
        ? activity.solutionL * lot.areaHa
        : activity.solutionL;
  return calculatePlannedQuantity({
    dose: input.dose,
    doseUnit: input.unit,
    doseType: input.basis,
    areaM2: lot.areaHa * 10000,
    plants: lot.plants,
    solutionVolumeL: solution,
  });
}
export const dateDifference = (planned: string, actual: string) =>
  daysBetween(planned, new Date(`${actual}T12:00:00Z`));
const actualUnit = z
  .string()
  .refine(
    (unit) => ["g", "kg", "cc", "ml", "L", "unidad"].includes(unit),
    "Selecciona una unidad válida.",
  );
export const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  ingredient: z.string().trim().max(160).default(""),
  category: z.string().trim().max(80).default("Insumo"),
  unit: actualUnit,
  dose: z.number().nonnegative().optional(),
  doseUnit: z.string().max(40).optional(),
  active: z.boolean().default(true),
});
export const executionSchema = z.object({
  id: z.string().uuid(),
  date: z.string().date(),
  outcome: z.enum(["completa", "parcial", "no_realizada"]),
  note: z.string().max(2000).default(""),
  inputs: z
    .array(
      z.object({
        productId: z.string().min(1),
        amount: z.number().nonnegative().optional(),
        unit: actualUnit,
        applied: z.boolean(),
        reason: z.string().max(200).optional(),
      }),
    )
    .max(30)
    .default([]),
});
export const commandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("savePlan"),
    clientId: z.string().uuid(),
    sourceId: z.string().nullable(),
    familyId: z.string().min(1),
    name: z.string().trim().min(2).max(120),
    activities: z.array(activitySchema).max(250),
  }),
  z.object({
    type: z.literal("createLot"),
    clientId: z.string().uuid(),
    name: z.string().trim().min(2).max(120),
    variety: z.string().trim().min(1).max(80),
    areaHa: z.number().positive().max(1000),
    plantingDate: z.string().date(),
    planId: z.string().min(1),
  }),
  z.object({
    type: z.literal("plantingDate"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    date: z.string().date(),
    expectedDate: z.string().date(),
  }),
  z.object({
    type: z.literal("execute"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
    execution: executionSchema,
  }),
  z.object({
    type: z.literal("details"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
    execution: executionSchema,
  }),
  z.object({
    type: z.literal("decision"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
    reason: z.string().trim().min(2).max(300),
  }),
  z.object({
    type: z.literal("extra"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activity: activitySchema,
    execution: executionSchema,
  }),
  z.object({
    type: z.literal("product"),
    clientId: z.string().uuid(),
    product: productSchema,
  }),
]);
export type Command = z.infer<typeof commandSchema>;

// El adaptador de demostración ejecuta exactamente las mismas decisiones de dominio.
// D3 (plan de desarrollo): espejo de la regla de operar_campo en 0005.
const OWNER_COMMANDS = ["savePlan", "createLot", "plantingDate", "decision"];
export function isOwnerCommand(workspace: Workspace, command: Command) {
  if (OWNER_COMMANDS.includes(command.type)) return true;
  return (
    command.type === "product" &&
    workspace.products.some((p) => p.id === command.product.id)
  );
}
export function applyCommand(
  workspace: Workspace,
  command: Command,
): Workspace {
  if (!workspace.owner && isOwnerCommand(workspace, command))
    throw new Error("Sólo el administrador de la finca puede hacer este cambio.");
  const state = structuredClone(workspace);
  if (command.type === "savePlan") {
    const previous = state.plans.find((p) => p.id === command.sourceId);
    if (command.sourceId && !previous)
      throw new Error("El plan ya no está disponible.");
    if (
      previous &&
      (previous.familyId !== command.familyId ||
        state.plans.some(
          (p) =>
            p.familyId === previous.familyId && p.version > previous.version,
        ))
    )
      throw new Error("Hay una versión más reciente. Ábrela antes de editar.");
    const version =
      Math.max(
        0,
        ...state.plans
          .filter((p) => p.familyId === command.familyId)
          .map((p) => p.version),
      ) + 1;
    state.plans.push({
      id: command.clientId,
      familyId: command.familyId,
      version,
      name: command.name,
      activities: sortedActivities(structuredClone(command.activities)),
    });
  }
  if (command.type === "createLot") {
    const plan = state.plans.find((p) => p.id === command.planId);
    if (!plan?.activities.length)
      throw new Error("Elige un plan con actividades.");
    state.lots.push(assignPlan(plan, { ...command, id: command.clientId }));
  }
  if (command.type === "product") {
    const existing = state.products.find((p) => p.id === command.product.id);
    if (
      state.products.some(
        (p) =>
          p.id !== command.product.id &&
          p.name.trim().toLocaleLowerCase() ===
            command.product.name.trim().toLocaleLowerCase(),
      )
    )
      throw new Error("Ya existe un producto con ese nombre.");
    state.products = [
      ...state.products.filter((p) => p.id !== command.product.id),
      command.product,
    ];
  }
  if (
    ["execute", "details", "decision", "extra", "plantingDate"].includes(
      command.type,
    ) &&
    "lotId" in command
  ) {
    const index = state.lots.findIndex((l) => l.id === command.lotId);
    if (index < 0) throw new Error("No encontramos este lote.");
    const lot = state.lots[index];
    if (command.type === "plantingDate") {
      if (lot.plantingDate !== command.expectedDate)
        throw new Error(
          "La fecha cambió. Actualiza el lote antes de continuar.",
        );
      state.lots[index] = plantingImpact(lot, command.date).lot;
    }
    if (command.type === "extra") {
      if (!lot.activities.some((a) => a.id === command.clientId))
        lot.activities.push({
          ...structuredClone(command.activity),
          id: command.clientId,
          date: command.execution.date,
          endDate: command.execution.date,
          originalDate: command.execution.date,
          extra: true,
          decision: "ninguna",
          executions: [command.execution],
        });
    }
    if (
      command.type === "execute" ||
      command.type === "decision" ||
      command.type === "details"
    ) {
      const activity = lot.activities.find((a) => a.id === command.activityId);
      if (!activity) throw new Error("No encontramos esta actividad.");
      if (command.type === "decision") activity.decision = "no_requerida";
      else if (command.type === "details") {
        const saved = activity.executions.find(
          (e) => e.id === command.execution.id,
        );
        if (!saved) throw new Error("El registro ya no está disponible.");
        saved.note = command.execution.note;
        saved.inputs = structuredClone(command.execution.inputs);
      } else if (
        !activity.executions.some((e) => e.id === command.execution.id)
      ) {
        if (activity.decision !== "ninguna")
          throw new Error("La actividad fue marcada como no requerida.");
        if (latestExecution(activity)?.outcome === "completa")
          throw new Error("Esta actividad ya está registrada.");
        activity.executions.push(command.execution);
      }
    }
  }
  state.loadedAt = new Date().toISOString();
  return state;
}
