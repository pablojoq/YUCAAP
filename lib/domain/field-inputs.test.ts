import { describe, expect, it } from "vitest";
import { calculateLaborAmount, expectedFieldAmount, normalizedMeasurement } from "./field-inputs";

describe("captura sencilla de campo", () => {
  const common = { plannedAmount: 100, lotAreaM2: 3000, lotPlants: 3600 };

  it("ajusta una recomendación al área realmente atendida", () => {
    expect(expectedFieldAmount({ ...common, basis: "superficie", treatedAreaM2: 1500 })).toBe(50);
  });

  it("ajusta mezclas usando cantidad y capacidad explícitas", () => {
    expect(expectedFieldAmount({ ...common, basis: "concentracion_mezcla", plannedSolutionVolumeL: 200, tankCount: 2, tankCapacityL: 200 })).toBe(200);
  });

  it("ajusta aplicaciones a la población tratada", () => {
    expect(expectedFieldAmount({ ...common, basis: "planta", treatedPlants: 1800 })).toBe(50);
  });

  it("calcula horas-persona y contratos fijos sin mezclarlos con dosis", () => {
    expect(calculateLaborAmount({ mode: "hora", workers: 3, quantity: 4, unitPrice: 2000 })).toBe(24000);
    expect(calculateLaborAmount({ mode: "fijo", unitPrice: 70000 })).toBe(70000);
  });

  it("conserva unidades contables sin convertirlas a masa", () => {
    expect(normalizedMeasurement(1200, "unidad")).toEqual({ value: 1200, dimension: "conteo" });
  });
});
