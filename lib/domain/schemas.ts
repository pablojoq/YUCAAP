import { z } from "zod";

export const productDraftSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  ingredient: z.string().trim().max(160).optional(),
  formulation: z.string().trim().max(120).optional(),
  applicationUnit: z.enum(["g", "kg", "ml", "cc", "L"]),
});

export const productCatalogMutationSchema = productDraftSchema.extend({
  id: z.string().uuid().optional(),
  state: z.enum(["activo", "descontinuado"]).default("activo"),
});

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
        plannedProductId: z.string().min(1).optional(),
        productId: z.string().uuid().optional(),
        newProduct: productDraftSchema.optional(),
        applied: z.boolean(),
        actualAmount: z.number().nonnegative().optional(),
        unit: z.string().optional(),
        reason: z.string().max(300).optional(),
        substitutionReason: z.string().max(300).optional(),
      }).refine((item) => Boolean(item.plannedProductId || item.productId || item.newProduct), "Producto sin referencia."),
    )
    .default([]),
});

export type QuickExecutionInput = z.infer<typeof quickExecutionSchema>;
export type ProductDraftInput = z.infer<typeof productDraftSchema>;

export const executionDetailsSchema = z.object({
  outcome: z.enum(["completa", "parcial", "no_realizada"]),
  executionDate: z.string().date(),
  estimatedDate: z.boolean().default(false),
  responsibleName: z.string().trim().max(160).optional(),
  areaM2: z.number().positive().max(10_000_000).optional(),
  hour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida.").optional(),
  solutionVolumeL: z.number().nonnegative().max(1_000_000).optional(),
  method: z.string().trim().max(200).optional(),
  equipment: z.string().trim().max(200).optional(),
  weather: z.string().trim().max(200).optional(),
  deviationReason: z.string().trim().max(1000).optional(),
  note: z.string().trim().max(2000).optional(),
  products: z.array(z.object({
    id: z.string().uuid(),
    applied: z.boolean(),
    amount: z.number().nonnegative().optional(),
    unit: z.string().trim().max(30).optional(),
    reason: z.string().trim().max(300).optional(),
    substitutionReason: z.string().trim().max(300).optional(),
  }).superRefine((product, context) => {
    if (!product.applied && !product.reason) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "Indica por qué no se aplicó el producto." });
    }
  })).default([]),
});

export type ExecutionDetailsInput = z.infer<typeof executionDetailsSchema>;

export const costMutationSchema = z.object({
  id: z.string().uuid().optional(),
  lotId: z.string().uuid(),
  description: z.string().trim().min(2).max(200),
  category: z.enum(["producto", "mano_obra", "maquinaria", "transporte", "analisis", "servicio", "otro"]),
  amount: z.number().int().nonnegative().optional(),
  state: z.enum(["real", "estimado", "por_confirmar"]),
  expenseDate: z.string().date(),
  executionId: z.string().uuid().optional(),
  note: z.string().trim().max(1000).optional(),
}).superRefine((cost, context) => {
  if (cost.state !== "por_confirmar" && (!cost.amount || cost.amount <= 0)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["amount"], message: "Indica un monto mayor que cero." });
  }
  if (cost.state === "estimado" && !cost.note) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "Explica cómo se estimó el monto." });
  }
});

export type CostMutationInput = z.infer<typeof costMutationSchema>;

export const createLotSchema = z.object({
  code: z.string().trim().min(2).max(30).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  crop: z.string().trim().min(2).max(60).default("yuca"),
  variety: z.string().trim().max(80).optional(),
  areaM2: z.coerce.number().positive().max(10_000_000),
  plantingDate: z.string().date(),
  rowDistanceM: z.coerce.number().positive().max(20),
  plantDistanceM: z.coerce.number().positive().max(20),
  realPlants: z.coerce.number().int().nonnegative().optional(),
});

export type CreateLotInput = z.infer<typeof createLotSchema>;

export const resolvePendingSchema = z.object({
  value: z.string().trim().min(1).max(1000),
});
