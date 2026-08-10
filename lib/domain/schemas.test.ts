import { describe, expect, it } from "vitest";
import { quickExecutionSchema } from "./schemas";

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
