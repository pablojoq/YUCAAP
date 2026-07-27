import { describe, expect, it } from "vitest";
import { allocateEqually, allocationsBalance } from "./costs";

describe("prorrateo", () => {
  it("asigna el redondeo a la última línea", () => {
    const result = allocateEqually(70000, ["rastra", "subsolado", "encamado"]);
    expect(result.map((item) => item.amount)).toEqual([23333, 23333, 23334]);
    expect(allocationsBalance(70000, result)).toBe(true);
  });
  it("rechaza grupos vacíos", () => {
    expect(() => allocateEqually(70000, [])).toThrow();
  });
});
