import { describe, expect, it } from "vitest";
import { calculateDose } from "./dose";

describe("motor dimensional de dosis", () => {
  it.each([
    ["Verango", { value: 500, unit: "cc", type: "superficie", productDimension: "volumen", areaM2: 3000 }, 150, "ml"],
    ["fertilizante", { value: 12, unit: "g", type: "planta", productDimension: "masa", plants: 3636 }, 43632, "g"],
    ["Abak", { value: 1, unit: "L", type: "concentracion_mezcla", productDimension: "volumen", solutionVolumeL: 100, mixtureBaseL: 200 }, 500, "ml"],
    ["Act Up", { value: 50, unit: "g", type: "concentracion_mezcla", productDimension: "masa", solutionVolumeL: 100, mixtureBaseL: 200 }, 25, "g"],
    ["Oxifluorfen", { value: 1.5, unit: "oz", type: "concentracion_mezcla", productDimension: "volumen", solutionVolumeL: 60, mixtureBaseL: 20 }, 133.08, "ml"],
    ["cal dolomítica", { value: 1000, unit: "kg", type: "superficie", productDimension: "masa", areaM2: 3000 }, 300000, "g"],
    ["Cytokin", { value: 350, unit: "cc", type: "superficie", productDimension: "volumen", areaM2: 3000 }, 105, "ml"],
  ] as const)("%s produce el resultado esperado", (_name, input, expected, unit) => {
    const result = calculateDose(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.displayValue).toBeCloseTo(expected, 1);
      expect(result.displayUnit).toBe(unit);
    }
  });

  it("prohíbe masa a volumen sin densidad", () => {
    const result = calculateDose({
      value: 2,
      unit: "kg",
      type: "total",
      productDimension: "volumen",
    });
    expect(result).toMatchObject({
      ok: false,
      code: "DENSIDAD_REQUERIDA",
      createsPending: true,
    });
  });

  it("no calcula concentración sin volumen de solución", () => {
    const result = calculateDose({
      value: 1,
      unit: "L",
      type: "concentracion_mezcla",
      productDimension: "volumen",
      mixtureBaseL: 200,
    });
    expect(result).toMatchObject({ ok: false, code: "VARIABLE_REQUERIDA" });
  });
});
