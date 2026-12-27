import { describe, expect, it } from "vitest";
import { compareDose, formatSfeDose, parseSfeDose } from "./sfe";
describe("parseSfeDose", () => {
  it("lee rangos y unidades comunes", () => {
    expect(parseSfeDose("1-2 Litros/Hectárea")).toEqual({ min: 1, max: 2, unit: "L/ha", perYear: false });
    expect(parseSfeDose("0,5 - 3 Litros/Hectárea")).toMatchObject({ min: 0.5, max: 3, unit: "L/ha" });
    expect(parseSfeDose("100 - 500 Kilogramos/Hectárea")).toMatchObject({ min: 100, max: 500, unit: "kg/ha" });
    expect(parseSfeDose("30 a 1000 Kilogramos/Hectárea/año")).toMatchObject({ min: 30, max: 1000, unit: "kg/ha", perYear: true });
    expect(parseSfeDose("2.15 - 4.3 Kilogramos/Hectárea")).toMatchObject({ min: 2.15, max: 4.3 });
    expect(parseSfeDose("0.25 - 0.30 Litros/Hectárea")).toMatchObject({ min: 0.25, max: 0.3 });
    expect(parseSfeDose("1 Litros/Ha/400 L de agua")).toMatchObject({ min: 1, max: 1, unit: "L/ha", water: "400 L de agua" });
    expect(parseSfeDose("2,5 – 3,0 L/ha")).toMatchObject({ min: 2.5, max: 3, unit: "L/ha" });
    expect(parseSfeDose("8 Gramos/planta")).toMatchObject({ min: 8, unit: "g/planta" });
  });
  it("convierte a unidades de la app", () => {
    expect(parseSfeDose("1 Kg/200 L de agua")).toMatchObject({ min: 1000, unit: "g/200L" });
    expect(parseSfeDose("150-300 ml/100 L agua")).toMatchObject({ min: 0.3, max: 0.6, unit: "L/200L" });
    expect(parseSfeDose("500 mL/200 L agua")).toMatchObject({ min: 0.5, unit: "L/200L" });
  });
  it("no inventa cuando el texto no es claro", () => {
    expect(parseSfeDose("20 Gramos/metro cuadrado")).toBeNull();
    expect(parseSfeDose("Aplicaciones terrestres: 40 Litros/Hectárea. Aéreas: 10 L")).toBeNull();
    expect(parseSfeDose("28-450 gramos")).toBeNull();
    expect(parseSfeDose("-")).toBeNull();
    expect(parseSfeDose("")).toBeNull();
  });
  it("formatea y compara", () => {
    const d = parseSfeDose("1-2 Litros/Hectárea")!;
    expect(formatSfeDose(d)).toBe("1–2 L/ha");
    expect(compareDose(1500, "ml/ha", d)).toBe("dentro");
    expect(compareDose(3, "L/ha", d)).toBe("encima");
    expect(compareDose(0.5, "L/ha", d)).toBe("debajo");
    expect(compareDose(2, "kg/ha", d)).toBeNull();
    expect(compareDose(50, "kg/ha", parseSfeDose("30 a 1000 Kilogramos/Hectárea/año"))).toBeNull();
  });
});
