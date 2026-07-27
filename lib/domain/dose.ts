import type { DoseError, DoseInput, DoseResult } from "./types";

const massFactors: Record<string, number> = {
  g: 1,
  kg: 1000,
};

const volumeFactors: Record<string, number> = {
  ml: 1,
  cc: 1,
  l: 1000,
  L: 1000,
  oz: 29.5735,
};

function fail(code: DoseError["code"], message: string): DoseError {
  return { ok: false, code, message, createsPending: true };
}

function normalize(
  value: number,
  unit: string,
  dimension: DoseInput["productDimension"],
  density?: number,
): { value: number; unit: "g" | "ml" } | DoseError {
  const mass = massFactors[unit];
  const volume = volumeFactors[unit];

  if (dimension === "masa" && mass) return { value: value * mass, unit: "g" };
  if (dimension === "volumen" && volume)
    return { value: value * volume, unit: "ml" };

  if (!density) {
    return fail(
      "DENSIDAD_REQUERIDA",
      "No se puede convertir masa y volumen sin densidad declarada.",
    );
  }

  if (dimension === "masa" && volume)
    return { value: value * volume * density, unit: "g" };
  if (dimension === "volumen" && mass)
    return { value: (value * mass) / density, unit: "ml" };

  return fail("UNIDAD_INCOMPATIBLE", `La unidad ${unit} no es reconocida.`);
}

export function calculateDose(input: DoseInput): DoseResult | DoseError {
  if (!Number.isFinite(input.value) || input.value < 0) {
    return fail("VALOR_INVALIDO", "La dosis debe ser un número no negativo.");
  }

  let multiplier = 1;
  switch (input.type) {
    case "superficie":
      if (input.areaM2 == null)
        return fail("VARIABLE_REQUERIDA", "Falta el área tratada.");
      multiplier = input.areaM2 / 10_000;
      break;
    case "planta":
      if (input.plants == null)
        return fail("VARIABLE_REQUERIDA", "Falta la cantidad de plantas.");
      multiplier = input.plants;
      break;
    case "concentracion_mezcla":
      if (input.solutionVolumeL == null || input.mixtureBaseL == null)
        return fail(
          "VARIABLE_REQUERIDA",
          "Falta el volumen de solución o la base de mezcla.",
        );
      multiplier = input.solutionVolumeL / input.mixtureBaseL;
      break;
    case "tanque":
      if (input.tankCount == null)
        return fail("VARIABLE_REQUERIDA", "Falta el número de tanques.");
      multiplier = input.tankCount;
      break;
    case "total":
      multiplier = 1;
  }

  const normalized = normalize(
    input.value * multiplier,
    input.unit,
    input.productDimension,
    input.densityGMl,
  );
  if ("ok" in normalized) return normalized;

  return {
    ok: true,
    original: { value: input.value, unit: input.unit },
    normalizedValue: normalized.value,
    normalizedUnit: normalized.unit,
    displayValue: Math.round(normalized.value * 100) / 100,
    displayUnit: normalized.unit,
  };
}
