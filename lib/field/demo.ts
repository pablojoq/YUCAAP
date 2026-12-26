import { addDays } from "@/lib/domain/schedule";
import {
  assignPlan,
  phaseFor,
  todayISO,
  type Plan,
  type PlanActivity,
  type Workspace,
} from "./domain";

export function demoWorkspace(): Workspace {
  const entries: [string, number][] = [
    ["Preparación del terreno", -30],
    ["Siembra", 0],
    ["Atomizo 1", 20],
    ["Fertilización al suelo 1", 24],
    ["Control de malezas", 32],
    ["Monitoreo del cultivo", 60],
    ["Evaluación de raíces", 120],
    ["Cosecha", 240],
  ];
  const plan: Plan = {
    id: "demo-plan",
    familyId: "demo-plan",
    name: "Plan Base Yuca",
    version: 1,
    activities: entries.map(
      ([name, day], i): PlanActivity => ({
        id: `demo-a-${i}`,
        code: `YUC-${i + 1}`,
        name,
        day,
        phase: phaseFor(day),
        before: 0,
        after: 0,
        description: "",
        kind: "dias_siembra",
        mandatory: true,
        inputs:
          i === 2
            ? [
                {
                  productId: "demo-product",
                  dose: 200,
                  unit: "cc/ha",
                  basis: "superficie",
                },
              ]
            : [],
      }),
    ),
  };
  const today = todayISO();
  const lots = [20, 24, -10].map((age, i) =>
    assignPlan(plan, {
      id: `demo-lot-${i + 1}`,
      name: `Lote ${i + 1}`,
      variety: ["Valencia", "Señorita", "Mangí"][i],
      areaHa: [0.3, 1.2, 0.5][i],
      plantingDate: addDays(today, -age),
    }),
  );
  lots[0].activities[0].executions.push({
    id: "demo-ex-1",
    date: lots[0].activities[0].date,
    outcome: "completa",
    note: "",
    inputs: [],
  });
  lots[0].activities[1].executions.push({
    id: "demo-ex-2",
    date: addDays(lots[0].plantingDate, 2),
    outcome: "completa",
    note: "",
    inputs: [],
  });
  return {
    actorId: "demo",
    organizationId: "demo",
    owner: true,
    planner: true,
    demo: true,
    plans: [plan],
    lots,
    members: [{ id: "demo", name: "Tú (demostración)", role: "propietario" }],
    archivedLots: [],
    archivedPlans: [],
    products: [
      {
        id: "demo-product",
        name: "Mirador 25 SC",
        ingredient: "Azoxystrobin",
        category: "Fungicida",
        unit: "cc",
        dose: 200,
        doseUnit: "cc/ha",
        active: true,
      },
    ],
    loadedAt: new Date().toISOString(),
  };
}
