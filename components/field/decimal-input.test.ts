import { describe, expect, it } from "vitest";
import { parseDecimal } from "./decimal-input";
describe("parseDecimal", () => {
  it("acepta coma y punto", () => {
    expect(parseDecimal("0,30")).toBe(0.3);
    expect(parseDecimal("0.30")).toBe(0.3);
    expect(parseDecimal(" 2 ")).toBe(2);
    expect(parseDecimal("1,5")).toBe(1.5);
  });
  it("vacío o inválido", () => {
    expect(parseDecimal("")).toBeUndefined();
    expect(parseDecimal(null)).toBeUndefined();
    expect(parseDecimal("abc")).toBeUndefined();
    expect(parseDecimal("1,2,3")).toBeUndefined();
  });
});
