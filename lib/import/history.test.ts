import { describe, expect, it } from "vitest";
import { validateHistoryRows } from "./history";

describe("importador histórico", () => {
  it("separa filas válidas y errores antes de confirmar", () => {
    const result = validateHistoryRows([
      { codigo: "ACT-014", fecha: "2026-06-18", actividad: "Atomizado", resultado: "parcial", costo_crc: "1000" },
      { codigo: "", fecha: "18/06/2026", actividad: "", resultado: "otro" },
    ]);
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].importKey).toBe("ACT-014:2026-06-18:parcial");
    expect(result.errors).toEqual([{ row: 3, issues: expect.any(Array) }]);
  });
});
