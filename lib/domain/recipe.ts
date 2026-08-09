export type PlannedQuantityInput = {
  dose: number;
  doseUnit: string;
  doseType: "superficie" | "planta" | "concentracion_mezcla" | "tanque" | "total";
  areaM2: number;
  plants: number;
  solutionVolumeL?: number | null;
};

export type PlannedQuantity = {
  value: number;
  unit: string;
  normalizedValue: number | null;
  normalizedUnit: "g" | "ml" | null;
};

function round(value: number) {
  return Math.round(value * 1000) / 1000;
}

export function calculatePlannedQuantity(input: PlannedQuantityInput): PlannedQuantity | null {
  if (!Number.isFinite(input.dose) || input.dose < 0) return null;
  const [rawUnit, denominator = ""] = input.doseUnit.split("/").map((part) => part.trim());
  if (!rawUnit) return null;
  let multiplier = 1;

  if (input.doseType === "superficie") {
    if (/\bha\b/i.test(denominator)) multiplier = input.areaM2 / 10_000;
    else {
      const areaBase = denominator.match(/([\d.,]+)\s*m(?:2|²)/i);
      if (!areaBase) return null;
      multiplier = input.areaM2 / Number(areaBase[1].replace(",", "."));
    }
  } else if (input.doseType === "planta") {
    multiplier = input.plants;
  } else if (input.doseType === "concentracion_mezcla") {
    const mixBase = denominator.match(/([\d.,]+)\s*l/i);
    if (!mixBase || input.solutionVolumeL == null) return null;
    multiplier = input.solutionVolumeL / Number(mixBase[1].replace(",", "."));
  } else if (input.doseType === "tanque") {
    return null;
  }

  const rawValue = input.dose * multiplier;
  const unit = rawUnit.toLowerCase();
  if (unit === "g" && rawValue >= 1000) return { value: round(rawValue / 1000), unit: "kg", normalizedValue: round(rawValue), normalizedUnit: "g" };
  if (unit === "kg") return { value: round(rawValue), unit: "kg", normalizedValue: round(rawValue * 1000), normalizedUnit: "g" };
  if (unit === "g") return { value: round(rawValue), unit: "g", normalizedValue: round(rawValue), normalizedUnit: "g" };
  if (["l", "lt", "litro", "litros"].includes(unit)) return { value: round(rawValue), unit: "L", normalizedValue: round(rawValue * 1000), normalizedUnit: "ml" };
  if (["cc", "ml"].includes(unit)) return { value: round(rawValue), unit: unit === "cc" ? "cc" : "ml", normalizedValue: round(rawValue), normalizedUnit: "ml" };
  if (["unidad", "unidades"].includes(unit)) return { value: Math.round(rawValue), unit: "unidad", normalizedValue: null, normalizedUnit: null };
  return null;
}
