import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  defaultScale,
  describeTiming,
  periodLabel,
  planConfig,
  quickPicks,
  scales,
  stageRange,
} from "./timing";

describe("programación relativa a la siembra", () => {
  it("describe días y ventanas en lenguaje natural", () => {
    expect(describeTiming(-25)).toBe("25 días antes de sembrar");
    expect(describeTiming(-1)).toBe("1 día antes de sembrar");
    expect(describeTiming(0)).toBe("El día de la siembra");
    expect(describeTiming(20)).toBe("20 días después de sembrar");
    expect(describeTiming(-28, -21)).toBe("Entre 28 y 21 días antes de sembrar");
    expect(describeTiming(15, 30)).toBe("Entre el día 15 y el 30");
    expect(describeTiming(0, 90)).toBe("Desde la siembra hasta el día 90");
    expect(describeTiming(-7, 0)).toBe("Desde 7 días antes hasta el día de la siembra");
    expect(describeTiming(-3, 5)).toBe("Desde 3 días antes hasta 5 días después de sembrar");
    expect(describeTiming(12, 12)).toBe("12 días después de sembrar");
  });
  it("usa etapas configurables con valores iniciales", () => {
    expect(stageRange("preparacion", DEFAULT_CONFIG)).toEqual([-60, -1]);
    expect(stageRange("vegetativo", DEFAULT_CONFIG)).toEqual([0, 150]);
    expect(stageRange("engrosamiento", DEFAULT_CONFIG)).toEqual([151, 300]);
    const custom = planConfig({ engStart: 181, harvest: 390 });
    expect(stageRange("vegetativo", custom)).toEqual([0, 180]);
    expect(planConfig({ harvest: 100, engStart: 151 }).harvest).toBe(152);
  });
  it("ofrece escalas sin tocar los días y elige una que muestre la labor", () => {
    const list = scales("vegetativo", DEFAULT_CONFIG);
    expect(list.find((s) => s.id === "m3")).toMatchObject({ min: 0, max: 90 });
    expect(defaultScale("preparacion", DEFAULT_CONFIG, -25).id).toBe("antes");
    expect(defaultScale("vegetativo", DEFAULT_CONFIG, 15, 30).id).toBe("mes1");
    expect(defaultScale("vegetativo", DEFAULT_CONFIG, 0, 90).id).toBe("m3");
    expect(defaultScale("vegetativo", DEFAULT_CONFIG, 200).id).toBe("ciclo");
    expect(scales("engrosamiento", DEFAULT_CONFIG, [{ day: 420 }]).at(-1)!.max).toBe(420);
  });
  it("tiene atajos por etapa", () => {
    expect(quickPicks("preparacion", DEFAULT_CONFIG)[0]).toEqual({ label: "4 semanas antes", day: -28, endDay: -21 });
    expect(quickPicks("vegetativo", DEFAULT_CONFIG).find((q) => q.label === "Primeros 3 meses")).toEqual({ label: "Primeros 3 meses", day: 0, endDay: 90 });
    expect(quickPicks("engrosamiento", DEFAULT_CONFIG).at(-1)).toEqual({ label: "Cosecha", day: 300 });
  });
  it("agrupa por periodos para la lista", () => {
    expect(periodLabel(-28)).toBe("4 semanas antes de sembrar");
    expect(periodLabel(-3)).toBe("Última semana antes de sembrar");
    expect(periodLabel(0)).toBe("Siembra");
    expect(periodLabel(5)).toBe("Primera semana");
    expect(periodLabel(20)).toBe("Primer mes");
    expect(periodLabel(45)).toBe("Mes 2");
    expect(periodLabel(151)).toBe("Mes 6");
  });
});

import { axisLabel, marginSentence } from "./timing";
import { isSpray } from "./domain";
describe("nomenclatura sencilla", () => {
  it("etiqueta ejes sin D+", () => {
    expect(axisLabel(0, 15)).toBe("Siembra");
    expect(axisLabel(15, 15)).toBe("Día 15");
    expect(axisLabel(60, 30)).toBe("2 meses");
    expect(axisLabel(30, 30)).toBe("1 mes");
    expect(axisLabel(-14, 7)).toBe("2 sem. antes");
    expect(axisLabel(-30, 30)).toBe("1 mes antes");
    expect(axisLabel(-10, 5)).toBe("10 días antes");
  });
  it("explica el margen", () => {
    expect(marginSentence(20, 2, 3)).toBe("Se considera a tiempo: entre el día 18 y el 23. Después aparece como atrasada.");
    expect(marginSentence(20, 0, 0)).toContain("sólo ese día");
  });
  it("estañones sólo para aspersión", () => {
    expect(isSpray({ name: "Atomizo 1" })).toBe(true);
    expect(isSpray({ name: "Encalado", method: "suelo" })).toBe(false);
    expect(isSpray({ name: "Drench 1" })).toBe(false);
    expect(isSpray({ name: "Fertilización", method: "aspersion" })).toBe(true);
  });
});
