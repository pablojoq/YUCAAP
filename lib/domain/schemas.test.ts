import { describe, expect, it } from "vitest";
import { costMutationSchema, executionDetailsSchema, productCatalogMutationSchema, quickExecutionSchema } from "./schemas";

const base = {
  clientId: "7dfe6b1c-cc03-4a1b-8687-cb07a38d6f56",
  plannedActivityId: "activity-1",
  outcome: "completa",
  executionDate: "2026-08-09",
  estimatedDate: false,
  durationSeconds: 40,
};

describe("contrato de productos en ejecución", () => {
  it("acepta producto planificado, de catálogo y nuevo", () => {
    const result = quickExecutionSchema.safeParse({ ...base, products: [
      { plannedProductId: "planned-1", applied: true, actualAmount: 12, unit: "kg" },
      { productId: "72f808a8-c81f-47d8-abfc-520255a32969", applied: true, actualAmount: 1, unit: "L" },
      { newProduct: { name: "Producto nuevo", category: "Fertilizante", applicationUnit: "kg" }, applied: true, actualAmount: 5, unit: "kg" },
    ] });
    expect(result.success).toBe(true);
  });

  it("rechaza una línea sin referencia de producto", () => {
    expect(quickExecutionSchema.safeParse({ ...base, products: [{ applied: true }] }).success).toBe(false);
  });
});

describe("detalle de una ejecución existente", () => {
  it("acepta campos de nivel 2 y productos confirmados", () => {
    const result = executionDetailsSchema.safeParse({
      outcome: "completa", executionDate: "2026-08-10", estimatedDate: false,
      responsibleName: "Andrey", areaM2: 2400, hour: "07:30", method: "Aplicación manual",
      equipment: "Bomba de espalda", weather: "Nublado", products: [{
        id: "72f808a8-c81f-47d8-abfc-520255a32969", applied: true, amount: 12, unit: "kg",
      }],
    });
    expect(result.success).toBe(true);
  });

  it("exige motivo cuando un producto no fue aplicado", () => {
    const result = executionDetailsSchema.safeParse({
      outcome: "parcial", executionDate: "2026-08-10", estimatedDate: false,
      products: [{ id: "72f808a8-c81f-47d8-abfc-520255a32969", applied: false }],
    });
    expect(result.success).toBe(false);
  });

  it("exige capacidad cuando se registran estañones", () => {
    const result = executionDetailsSchema.safeParse({
      outcome: "completa", executionDate: "2026-08-10", estimatedDate: false,
      tankCount: 2, workMode: "ninguno", products: [],
    });
    expect(result.success).toBe(false);
  });

  it("exige personas y tiempo para mano de obra por hora", () => {
    const result = executionDetailsSchema.safeParse({
      outcome: "completa", executionDate: "2026-08-10", estimatedDate: false,
      workMode: "hora", workers: 2, products: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("registro de costos", () => {
  const cost = {
    lotId: "7dfe6b1c-cc03-4a1b-8687-cb07a38d6f56", description: "Aplicación de fertilizante",
    category: "producto", expenseDate: "2026-08-10",
  };

  it("acepta un gasto real y uno por confirmar sin monto", () => {
    expect(costMutationSchema.safeParse({ ...cost, state: "real", amount: 70000 }).success).toBe(true);
    expect(costMutationSchema.safeParse({ ...cost, state: "por_confirmar" }).success).toBe(true);
  });

  it("exige una explicación para montos estimados", () => {
    expect(costMutationSchema.safeParse({ ...cost, state: "estimado", amount: 25000 }).success).toBe(false);
    expect(costMutationSchema.safeParse({ ...cost, state: "estimado", amount: 25000, note: "Cotización verbal" }).success).toBe(true);
  });
});

describe("precio sencillo de catálogo", () => {
  const product = { name: "Fertilizante 20-20-20", category: "Fertilizante", applicationUnit: "kg", state: "activo" };

  it("acepta una presentación completa", () => {
    expect(productCatalogMutationSchema.safeParse({
      ...product, purchaseQuantity: 50, purchaseUnit: "kg", purchasePrice: 32000,
    }).success).toBe(true);
    expect(productCatalogMutationSchema.safeParse({
      ...product, purchaseQuantity: 1000, purchaseUnit: "unidad", purchasePrice: 25000,
    }).success).toBe(true);
  });

  it("rechaza un precio sin presentación", () => {
    expect(productCatalogMutationSchema.safeParse({ ...product, purchasePrice: 32000 }).success).toBe(false);
  });
});
