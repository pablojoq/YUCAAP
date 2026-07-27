import { z } from "zod";

const rowSchema = z.object({
  codigo: z.string().min(1),
  fecha: z.string().date(),
  actividad: z.string().min(1),
  resultado: z.enum(["completa", "parcial", "no_realizada"]),
  costo_crc: z.coerce.number().nonnegative().optional(),
  fecha_estimada: z
    .string()
    .optional()
    .transform((value) => value?.toLowerCase() === "si"),
  notas: z.string().optional(),
});

export type HistoryRow = z.infer<typeof rowSchema> & { importKey: string };

export function validateHistoryRows(rows: Record<string, unknown>[]) {
  const valid: HistoryRow[] = [];
  const errors: { row: number; issues: string[] }[] = [];
  rows.forEach((row, index) => {
    const result = rowSchema.safeParse(row);
    if (!result.success) {
      errors.push({ row: index + 2, issues: result.error.issues.map((issue) => issue.message) });
      return;
    }
    valid.push({
      ...result.data,
      importKey: `${result.data.codigo}:${result.data.fecha}:${result.data.resultado}`,
    });
  });
  return { valid, errors };
}
