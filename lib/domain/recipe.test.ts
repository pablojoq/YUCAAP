import { describe, expect, it } from "vitest";
import { calculatePlannedQuantity } from "./recipe";

describe("cantidades planificadas desde recetas", () => {
  it("escala dosis por hectárea", () => {
    expect(calculatePlannedQuantity({ dose: 500, doseUnit: "cc/ha", doseType: "superficie", areaM2: 3000, plants: 0 })).toMatchObject({ value: 150, unit: "cc", normalizedValue: 150, normalizedUnit: "ml" });
  });
  it("escala referencias por 3000 m2", () => {
    expect(calculatePlannedQuantity({ dose: 300, doseUnit: "kg/3000 m2", doseType: "superficie", areaM2: 4500, plants: 0 })).toMatchObject({ value: 450, unit: "kg" });
  });
  it("convierte gramos por planta a kg legibles", () => {
    expect(calculatePlannedQuantity({ dose: 12, doseUnit: "g/planta", doseType: "planta", areaM2: 0, plants: 3571 })).toMatchObject({ value: 42.852, unit: "kg", normalizedValue: 42852 });
  });
  it("respeta el volumen de mezcla", () => {
    expect(calculatePlannedQuantity({ dose: 1, doseUnit: "L/200 L", doseType: "concentracion_mezcla", areaM2: 0, plants: 0, solutionVolumeL: 100 })).toMatchObject({ value: 0.5, unit: "L" });
  });
  it("mantiene materiales contables sin falsa normalización", () => {
    expect(calculatePlannedQuantity({ dose: 1, doseUnit: "unidad/planta", doseType: "planta", areaM2: 0, plants: 4000 })).toEqual({ value: 4000, unit: "unidad", normalizedValue: null, normalizedUnit: null });
  });
});
