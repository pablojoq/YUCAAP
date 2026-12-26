import { describe, expect, it } from "vitest";
import { buildDigest, digestEmail, type DigestActivity } from "./digest";

const base: DigestActivity = {
  name: "Labor",
  lotName: "Lote 1",
  scheduled: "2026-12-28",
  windowAfter: 0,
  executed: false,
  decision: "ninguna",
  archived: false,
};
const today = "2026-12-28";

describe("resumen semanal", () => {
  it("no envía nada si no hay pendientes", () => {
    expect(buildDigest([], today)).toBeNull();
    expect(
      buildDigest(
        [
          { ...base, executed: true },
          { ...base, decision: "no_requerida" },
          { ...base, archived: true },
          { ...base, scheduled: "2027-02-01" },
        ],
        today,
      ),
    ).toBeNull();
  });
  it("separa esta semana, atrasadas recientes y viejas", () => {
    const d = buildDigest(
      [
        { ...base, name: "Hoy" },
        { ...base, name: "En ventana", scheduled: "2026-12-25", windowAfter: 5 },
        { ...base, name: "Jueves", scheduled: "2026-12-31" },
        { ...base, name: "Fuera de semana", scheduled: "2027-01-04" },
        { ...base, name: "Atrasada", scheduled: "2026-12-20", windowAfter: 2 },
        { ...base, name: "Vieja", scheduled: "2026-10-01" },
      ],
      today,
    )!;
    expect(d.upcoming.map((i) => i.name)).toEqual(["En ventana", "Hoy", "Jueves"]);
    expect(d.overdue).toEqual([{ name: "Atrasada", lotName: "Lote 1", date: "2026-12-22", days: 6 }]);
    expect(d.olderCount).toBe(1);
    const mail = digestEmail(d, "https://yucaapp.vercel.app/");
    expect(mail.subject).toBe("YucaApp · 3 para esta semana, 2 atrasadas");
    expect(mail.text).toContain("· Lote 1 · Atrasada (venció hace 6 días)");
    expect(mail.text).toContain("· Lote 1 · Jueves (en 3 días)");
    expect(mail.text).toContain("https://yucaapp.vercel.app/hoy");
  });
});
