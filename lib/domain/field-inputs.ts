export type FieldBasis = "superficie" | "planta" | "concentracion_mezcla" | "tanque" | "total";

export function expectedFieldAmount(input: {
  plannedAmount: number;
  basis?: FieldBasis;
  lotAreaM2: number;
  treatedAreaM2?: number;
  lotPlants: number;
  treatedPlants?: number;
  plannedSolutionVolumeL?: number;
  tankCount?: number;
  tankCapacityL?: number;
}) {
  let multiplier = 1;
  if (input.basis === "superficie" && input.treatedAreaM2 != null && input.lotAreaM2 > 0) {
    multiplier = input.treatedAreaM2 / input.lotAreaM2;
  } else if (input.basis === "planta" && input.treatedPlants != null && input.lotPlants > 0) {
    multiplier = input.treatedPlants / input.lotPlants;
  } else if (input.basis === "concentracion_mezcla" && input.plannedSolutionVolumeL && input.tankCount && input.tankCapacityL) {
    multiplier = (input.tankCount * input.tankCapacityL) / input.plannedSolutionVolumeL;
  } else if (input.basis === "tanque" && input.tankCount) {
    multiplier = input.tankCount;
  }
  return Math.round(input.plannedAmount * multiplier * 1000) / 1000;
}

export function calculateLaborAmount(input: {
  mode: "ninguno" | "hora" | "jornada" | "fijo";
  workers?: number;
  quantity?: number;
  unitPrice?: number;
}) {
  if (input.unitPrice == null) return null;
  if (input.mode === "fijo") return Math.round(input.unitPrice);
  if (!["hora", "jornada"].includes(input.mode) || !input.workers || !input.quantity) return null;
  return Math.round(input.workers * input.quantity * input.unitPrice);
}

export function normalizedMeasurement(amount?: number, unit?: string) {
  if (amount == null || !unit) return null;
  if (unit === "kg") return { value: amount * 1000, dimension: "masa" as const };
  if (unit === "g") return { value: amount, dimension: "masa" as const };
  if (unit === "L") return { value: amount * 1000, dimension: "volumen" as const };
  if (unit === "ml" || unit === "cc") return { value: amount, dimension: "volumen" as const };
  if (unit === "unidad") return { value: amount, dimension: "conteo" as const };
  return null;
}
