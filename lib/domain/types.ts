export type Role = "propietario" | "operador";
export type Dimension = "masa" | "volumen";
export type DoseType =
  | "superficie"
  | "planta"
  | "concentracion_mezcla"
  | "tanque"
  | "total";

export type DoseInput = {
  value: number;
  unit: string;
  type: DoseType;
  productDimension: Dimension;
  areaM2?: number;
  plants?: number;
  solutionVolumeL?: number;
  mixtureBaseL?: number;
  tankCount?: number;
  densityGMl?: number;
};

export type DoseResult = {
  ok: true;
  original: { value: number; unit: string };
  normalizedValue: number;
  normalizedUnit: "g" | "ml";
  displayValue: number;
  displayUnit: string;
};

export type DoseError = {
  ok: false;
  code:
    | "VARIABLE_REQUERIDA"
    | "UNIDAD_INCOMPATIBLE"
    | "DENSIDAD_REQUERIDA"
    | "VALOR_INVALIDO";
  message: string;
  createsPending: true;
};

export type PlannedActivity = {
  id: string;
  code: string;
  name: string;
  category?: string;
  phase?: string;
  dayOffset?: number;
  detail?: string;
  originalDate: string;
  scheduledDate: string;
  windowMinDays: number;
  windowMaxDays: number;
  mandatory: boolean;
  conditional?: boolean;
  decision?: "ninguna" | "cancelada" | "no_requerida";
  products?: {
    id: string;
    name: string;
    state?: "activo" | "descontinuado";
    plannedAmount: number;
    plannedUnit: string;
  }[];
  execution?: {
    id?: string;
    date: string;
    outcome: "completa" | "parcial" | "no_realizada";
    registeredAt: string;
    direct: boolean;
    durationSeconds: number;
    complete: boolean;
    products?: {
      name: string;
      applied: boolean;
      amount?: number;
      unit?: string;
      reason?: string;
    }[];
  };
};

export type ActivitySituation =
  | "programada"
  | "en_ventana"
  | "pendiente_decision"
  | "atrasada"
  | "ejecutada"
  | "parcial"
  | "cancelada"
  | "no_requerida";

export type CostAllocation = {
  executionId: string;
  amount: number;
};

export type ExecutionDetail = {
  id: string;
  lotId: string;
  activity: {
    id: string;
    code: string;
    name: string;
    mixingRelevant: boolean;
    populationRelevant: boolean;
    plannedSolutionVolumeL?: number;
  };
  outcome: "completa" | "parcial" | "no_realizada";
  executionDate: string;
  estimatedDate: boolean;
  responsibleName?: string;
  areaM2?: number;
  plantsTreated?: number;
  hour?: string;
  solutionVolumeL?: number;
  tankCount?: number;
  tankCapacityL?: number;
  workers?: number;
  workMode: "ninguno" | "hora" | "jornada" | "fijo";
  workQuantity?: number;
  laborUnitPrice?: number;
  method?: string;
  equipment?: string;
  weather?: string;
  deviationReason?: string;
  note?: string;
  complete: boolean;
  products: {
    id: string;
    name: string;
    applied: boolean;
    amount?: number;
    unit?: string;
    reason?: string;
    substitutionReason?: string;
    plannedAmount?: number;
    plannedUnit?: string;
    basis?: "superficie" | "planta" | "concentracion_mezcla" | "tanque" | "total";
  }[];
};
