import type { CatalogEntry } from "./sfe";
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
] as const;
// Forma de aplicación de la labor. La cuenta de estañones sólo aplica a aspersión.
export const methods = ["aspersion", "drench", "suelo", "otro"] as const;
export const methodNames: Record<(typeof methods)[number], string> = {
  aspersion: "Aspersión (estañón)",
  drench: "Drench",
  suelo: "Al suelo / al voleo",
  otro: "Otra",
};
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
    method: z.enum(methods).optional(),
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
  // 0008 · límites de etapa y cosecha prevista; ausente = valores iniciales.
  config?: { prepStart: number; engStart: number; harvest: number };
};
export const planConfigSchema = z
  .object({
    prepStart: z.number().int().min(-730).max(-1),
    engStart: z.number().int().min(1).max(3650),
    harvest: z.number().int().min(2).max(3650),
  })
  .refine((c) => c.harvest > c.engStart, "La cosecha debe ser después del inicio de engrosamiento.");
export type Product = {
  id: string;
  name: string;
  ingredient: string;
  category: string;
  unit: string;
  dose?: number;
  doseUnit?: string;
  active: boolean;
  // 0010 · ficha del catálogo SFE vinculada (opcional).
  catalogId?: string;
  catalog?: CatalogEntry;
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
  // 0006 · medición del piloto (vacíos en registros anteriores o en demostración)
  registeredBy?: string;
  registeredAt?: string;
  responsibleId?: string | null;
  reportedBy?: string;
  indirect?: boolean;
  durationSec?: number;
  capturedAt?: string;
  // 0009 · fecha de la última corrección, si la hubo.
  correctedAt?: string;
};
export type Member = { id: string; name: string; role: string };
// snapshot sólo existe en la demostración, para poder restaurar sin servidor.
export type ArchivedLot = { id: string; name: string; reason: string; snapshot?: Lot };
export type ArchivedPlan = {
  familyId: string;
  name: string;
  version: number;
  reason: string;
  snapshot?: Plan[];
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
  owner: boolean; // administrador
  planner: boolean; // administrador o técnico (0007)
  demo: boolean;
  plans: Plan[];
  lots: Lot[];
  products: Product[];
  members: Member[];
  archivedLots: ArchivedLot[];
  archivedPlans: ArchivedPlan[];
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
    config: source.config,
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
// 0011 · pasar un lote existente a otro plan (normalmente la versión nueva del suyo).
// Se conserva lo que ya tiene historia (registros, decisiones, adicionales); lo pendiente
// del plan anterior se reemplaza por las labores del plan nuevo, sin repetir nombres.
const sameName = (a: string) => a.trim().toLocaleLowerCase("es");
export function keepsHistory(a: LotActivity) {
  return a.extra || a.decision !== "ninguna" || a.executions.length > 0;
}
export function planSync(lot: Lot, plan: Plan) {
  const kept = lot.activities.filter(keepsHistory);
  const removed = lot.activities.filter((a) => !keepsHistory(a));
  const names = new Set(kept.map((a) => sameName(a.name)));
  const fresh = assignPlan(plan, lot);
  const added = fresh.activities.filter((a) => !names.has(sameName(a.name)));
  const addedIds = new Set(added.map((a) => a.id));
  return {
    kept,
    removed,
    added: added.map((a) => ({
      ...a,
      dependsOn: a.dependsOn && addedIds.has(a.dependsOn) ? a.dependsOn : null,
    })),
  };
}
/** La versión más reciente de la familia del plan del lote, si es distinta de la que usa. */
export function newerPlanFor(lot: Lot, plans: Plan[]) {
  const current = plans.find((p) => p.id === lot.planId);
  if (!current) return undefined;
  const latest = plans
    .filter((p) => p.familyId === current.familyId)
    .reduce((a, b) => (b.version > a.version ? b : a), current);
  return latest.id !== current.id && latest.activities.length ? latest : undefined;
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
// Sin forma de aplicación elegida, sólo se supone aspersión por el nombre.
export function isSpray(a: Pick<PlanActivity, "method" | "name">) {
  if (a.method) return a.method === "aspersion";
  return /atomiz|aspers|fumig|spray/i.test(a.name);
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
  catalogId: z.string().max(40).optional(),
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
  // 0006 · quién hizo la labor (null = otra persona sin cuenta), cuánto tardó el
  // registro y cuándo se capturó en el teléfono. Opcionales para colas antiguas.
  responsibleId: z.string().uuid().nullable().optional(),
  reportedBy: z.string().trim().max(120).optional(),
  durationSec: z.number().int().positive().max(86400).optional(),
  capturedAt: z.string().datetime().optional(),
});
export const commandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("savePlan"),
    clientId: z.string().uuid(),
    sourceId: z.string().nullable(),
    familyId: z.string().min(1),
    name: z.string().trim().min(2).max(120),
    activities: z.array(activitySchema).max(250),
    config: planConfigSchema.optional(),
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
    type: z.literal("syncLotPlan"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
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
    execution: executionSchema.extend({ id: z.string().min(1) }),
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
  // 0006 · gestión y correcciones
  z.object({
    type: z.literal("editLot"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    name: z.string().trim().min(2).max(120),
    variety: z.string().trim().min(1).max(80),
    areaHa: z.number().positive().max(1000),
  }),
  z.object({
    type: z.literal("archiveLot"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    reason: z.string().trim().min(2).max(300),
  }),
  z.object({
    type: z.literal("restoreLot"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
  }),
  z.object({
    type: z.literal("archivePlan"),
    clientId: z.string().uuid(),
    familyId: z.string().min(1),
    reason: z.string().trim().min(2).max(300),
  }),
  z.object({
    type: z.literal("restorePlan"),
    clientId: z.string().uuid(),
    familyId: z.string().min(1),
  }),
  z.object({
    type: z.literal("correct"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
    // Corrige un registro existente: su id viene del servidor (o de la demostración).
    execution: executionSchema.extend({ id: z.string().min(1) }),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    type: z.literal("annul"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
    executionId: z.string().min(1),
    reason: z.string().trim().min(2).max(300),
  }),
  z.object({
    type: z.literal("reschedule"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
    date: z.string().date(),
    expectedDate: z.string().date(),
    reason: z.string().trim().min(2).max(300),
  }),
  z.object({
    type: z.literal("undoDecision"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
  }),
  z.object({
    type: z.literal("removeExtra"),
    clientId: z.string().uuid(),
    lotId: z.string().min(1),
    activityId: z.string().min(1),
    reason: z.string().trim().min(2).max(300),
  }),
]);
export type Command = z.infer<typeof commandSchema>;

// El adaptador de demostración ejecuta exactamente las mismas decisiones de dominio.
// D3 (plan de desarrollo): espejo de la regla de operar_campo en 0005.
// 0007 · espejo de los permisos de operar_campo.
const ADMIN_COMMANDS = [
  "createLot",
  "syncLotPlan",
  "plantingDate",
  "editLot",
  "archiveLot",
  "restoreLot",
  "archivePlan",
  "restorePlan",
];
const PLANNER_COMMANDS = ["savePlan", "decision", "reschedule", "undoDecision", "removeExtra"];
const ANNUL_WINDOW_MS = 24 * 3600 * 1000;
// El autor anula su registro durante 24 horas; el administrador, siempre.
export function canAnnul(
  workspace: Workspace,
  execution: Execution,
  now = Date.now(),
) {
  if (workspace.owner) return true;
  if (!execution.registeredBy || execution.registeredBy !== workspace.actorId)
    return false;
  const at = Date.parse(execution.registeredAt ?? "");
  return Number.isFinite(at) && now - at < ANNUL_WINDOW_MS;
}
export function requiredRole(workspace: Workspace, command: Command) {
  if (ADMIN_COMMANDS.includes(command.type)) return "admin" as const;
  if (PLANNER_COMMANDS.includes(command.type)) return "planner" as const;
  if (command.type === "product" && workspace.products.some((p) => p.id === command.product.id))
    return "planner" as const;
  return null;
}
export function applyCommand(
  workspace: Workspace,
  command: Command,
): Workspace {
  const role = requiredRole(workspace, command);
  if (role === "admin" && !workspace.owner)
    throw new Error("Sólo el administrador de la finca puede hacer este cambio.");
  if (role === "planner" && !workspace.planner)
    throw new Error("Sólo el técnico o el administrador de la finca puede hacer este cambio.");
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
      config: command.config ?? previous?.config,
    });
  }
  if (command.type === "syncLotPlan") {
    const lot = state.lots.find((l) => l.id === command.lotId);
    const plan = state.plans.find((p) => p.id === command.planId);
    if (!lot) throw new Error("No encontramos el lote.");
    if (!plan?.activities.length) throw new Error("Elige un plan con actividades.");
    const { kept, added } = planSync(lot, plan);
    state.lots = state.lots.map((l) =>
      l.id === lot.id
        ? {
            ...l,
            planId: plan.id,
            planName: plan.name,
            planVersion: plan.version,
            activities: sortedActivities([...kept, ...added]),
          }
        : l,
    );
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
      {
        ...command.product,
        // La ficha completa viene del servidor; se conserva si el vínculo no cambió.
        catalog:
          (command.product as Product).catalog ??
          (existing?.catalogId === command.product.catalogId ? existing?.catalog : undefined),
      },
    ];
  }
  if (command.type === "archivePlan" || command.type === "restorePlan") {
    if (command.type === "archivePlan") {
      const family = state.plans.filter((p) => p.familyId === command.familyId);
      if (!family.length) throw new Error("No encontramos este plan.");
      const latest = family.reduce((a, b) => (b.version > a.version ? b : a));
      state.plans = state.plans.filter((p) => p.familyId !== command.familyId);
      state.archivedPlans = [
        ...state.archivedPlans,
        {
          familyId: command.familyId,
          name: latest.name,
          version: latest.version,
          reason: command.reason,
          snapshot: state.demo ? family : undefined,
        },
      ];
    } else {
      const archived = state.archivedPlans.find((p) => p.familyId === command.familyId);
      if (!archived) throw new Error("No encontramos este plan archivado.");
      state.archivedPlans = state.archivedPlans.filter((p) => p !== archived);
      if (archived.snapshot) state.plans = [...state.plans, ...archived.snapshot];
    }
  }
  if (command.type === "restoreLot") {
    const archived = state.archivedLots.find((l) => l.id === command.lotId);
    if (!archived) throw new Error("No encontramos este lote archivado.");
    state.archivedLots = state.archivedLots.filter((l) => l !== archived);
    if (archived.snapshot) state.lots = [...state.lots, archived.snapshot];
  }
  if (command.type === "editLot" || command.type === "archiveLot") {
    const index = state.lots.findIndex((l) => l.id === command.lotId);
    if (index < 0) throw new Error("No encontramos este lote.");
    const lot = state.lots[index];
    if (command.type === "editLot")
      state.lots[index] = { ...lot, name: command.name, variety: command.variety, areaHa: command.areaHa };
    else {
      state.lots.splice(index, 1);
      state.archivedLots = [
        ...state.archivedLots,
        { id: lot.id, name: lot.name, reason: command.reason, snapshot: state.demo ? lot : undefined },
      ];
    }
  }
  if (command.type === "correct") {
    const lot = state.lots.find((l) => l.id === command.lotId);
    if (!lot) throw new Error("No encontramos este lote.");
    const activity = lot.activities.find((a) => a.id === command.activityId);
    if (!activity) throw new Error("No encontramos esta actividad.");
    const saved = activity.executions.find((e) => e.id === command.execution.id);
    if (!saved) throw new Error("El registro ya no está disponible.");
    if (!canAnnul(workspace, saved))
      throw new Error("Sólo puedes corregir tus registros de las últimas 24 horas.");
    const next = command.execution;
    if (next.date > todayISO()) throw new Error("La fecha no puede ser futura.");
    if (
      next.outcome === "completa" &&
      activity.executions.some((e) => e.id !== saved.id && e.outcome === "completa")
    )
      throw new Error("Esta actividad ya tiene otro registro completo.");
    saved.date = next.date;
    saved.outcome = next.outcome;
    saved.note = next.note;
    saved.inputs = structuredClone(next.inputs);
    if ("responsibleId" in next) {
      saved.responsibleId = next.responsibleId ?? null;
      saved.indirect = (next.responsibleId ?? null) !== (saved.registeredBy ?? workspace.actorId);
    }
    saved.reportedBy = next.reportedBy;
    saved.correctedAt = new Date().toISOString();
  }
  if (
    command.type === "annul" ||
    command.type === "reschedule" ||
    command.type === "undoDecision" ||
    command.type === "removeExtra"
  ) {
    const lot = state.lots.find((l) => l.id === command.lotId);
    if (!lot) throw new Error("No encontramos este lote.");
    const activity = lot.activities.find((a) => a.id === command.activityId);
    if (!activity) throw new Error("No encontramos esta actividad.");
    if (command.type === "annul") {
      const execution = activity.executions.find((e) => e.id === command.executionId);
      if (!execution) throw new Error("El registro ya no está disponible.");
      if (!canAnnul(workspace, execution))
        throw new Error("Sólo puedes anular tus registros de las últimas 24 horas.");
      activity.executions = activity.executions.filter((e) => e !== execution);
      if (activity.extra && !activity.executions.length)
        lot.activities = lot.activities.filter((a) => a !== activity);
    } else if (command.type === "reschedule") {
      if (activity.date !== command.expectedDate)
        throw new Error("La fecha cambió. Actualiza el lote antes de continuar.");
      if (command.date === activity.date) throw new Error("Elige una fecha diferente.");
      if (activity.executions.length) throw new Error("La actividad ya tiene un registro.");
      const span = daysBetween(activity.date, new Date(`${activity.endDate}T12:00:00Z`));
      activity.date = command.date;
      activity.endDate = addDays(command.date, span);
    } else if (command.type === "undoDecision") {
      if (activity.decision === "ninguna") throw new Error("La actividad no tiene decisión.");
      activity.decision = "ninguna";
    } else {
      if (!activity.extra) throw new Error("Sólo se quitan actividades adicionales.");
      lot.activities = lot.activities.filter((a) => a !== activity);
    }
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

// 0006 · Indicadores de adopción del piloto (docs/piloto-30-45-dias.md).
// «Directo»: el registro no fue hecho por otra persona en nombre del responsable.
// «A tiempo»: capturado a más tardar el día siguiente a la labor.
export function adoptionMetrics(workspace: Workspace, today = todayISO(), windowDays = 30) {
  const since = addDays(today, -windowDays);
  const records = workspace.lots.flatMap((lot) =>
    lot.activities.flatMap((a) => a.executions),
  ).filter((e) => (e.registeredAt ?? `${e.date}T12:00:00Z`).slice(0, 10) >= since);
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
  const direct = records.filter((e) => !e.indirect).length;
  const onTime = records.filter((e) => {
    const at = e.capturedAt ?? e.registeredAt;
    return at ? at.slice(0, 10) <= addDays(e.date, 1) : false;
  }).length;
  const durations = records
    .map((e) => e.durationSec)
    .filter((d): d is number => typeof d === "number")
    .sort((a, b) => a - b);
  const mid = Math.floor(durations.length / 2);
  const median = durations.length
    ? durations.length % 2
      ? durations[mid]
      : Math.round((durations[mid - 1] + durations[mid]) / 2)
    : null;
  const notRecorded = workspace.lots.flatMap((lot) =>
    lot.activities.filter(
      (a) =>
        !a.extra &&
        a.decision === "ninguna" &&
        !a.executions.length &&
        a.endDate < addDays(today, -14),
    ),
  ).length;
  return {
    total: records.length,
    directPct: pct(direct, records.length),
    onTimePct: pct(onTime, records.length),
    medianSec: median,
    measured: durations.length,
    notRecorded,
  };
}
