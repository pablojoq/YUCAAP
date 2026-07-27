import { z } from "zod";

export const quickExecutionSchema = z.object({
  clientId: z.string().uuid(),
  plannedActivityId: z.string().min(1),
  outcome: z.enum(["completa", "parcial", "no_realizada"]),
  executionDate: z.string().date(),
  estimatedDate: z.boolean().default(false),
  note: z.string().trim().max(1000).optional(),
  durationSeconds: z.number().int().min(1).max(3600),
  products: z
    .array(
      z.object({
        plannedProductId: z.string(),
        applied: z.boolean(),
        actualAmount: z.number().nonnegative().optional(),
        unit: z.string().optional(),
        reason: z.string().max(300).optional(),
      }),
    )
    .default([]),
});

export type QuickExecutionInput = z.infer<typeof quickExecutionSchema>;
