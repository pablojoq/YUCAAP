import type { CostAllocation } from "./types";

export function allocateEqually(
  total: number,
  executionIds: string[],
): CostAllocation[] {
  if (!Number.isInteger(total) || total < 0)
    throw new Error("El monto debe expresarse en unidades monetarias enteras.");
  if (!executionIds.length) throw new Error("Debe seleccionar actividades.");

  const base = Math.floor(total / executionIds.length);
  return executionIds.map((executionId, index) => ({
    executionId,
    amount:
      index === executionIds.length - 1
        ? total - base * (executionIds.length - 1)
        : base,
  }));
}

export function allocationsBalance(
  total: number,
  allocations: CostAllocation[],
): boolean {
  return allocations.reduce((sum, item) => sum + item.amount, 0) === total;
}
