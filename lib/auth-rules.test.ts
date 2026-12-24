import { describe, it, expect } from "vitest";
import {
  emailSchema,
  passwordSchema,
  safeDestination,
  selectFarm,
} from "./auth-rules";
describe("Cuenta y contexto de finca", () => {
  it("normaliza correos", () =>
    expect(emailSchema.parse(" A@Example.com ")).toBe("a@example.com"));
  it("rechaza vacías, cortas y diferentes", () => {
    for (const v of [
      { password: "", confirm: "" },
      { password: "123", confirm: "123" },
      { password: "12345678", confirm: "87654321" },
    ])
      expect(passwordSchema.safeParse(v).success).toBe(false);
  });
  it("acepta contraseñas coincidentes", () =>
    expect(
      passwordSchema.safeParse({
        password: "Segura123!",
        confirm: "Segura123!",
      }).success,
    ).toBe(true));
  it("bloquea redirecciones externas y rutas arbitrarias", () => {
    for (const value of [
      "https://evil.test",
      "//evil.test",
      "/api/farms",
      "/hoy?next=evil",
    ])
      expect(safeDestination(value)).toBe("/hoy");
    expect(safeDestination("/auth/invite")).toBe("/auth/invite");
  });
  it("selecciona sólo membresías reales sin caer a otra al revocar", () => {
    const m = [{ organizacion_id: "a" }, { organizacion_id: "b" }];
    expect(selectFarm(m)).toBeNull();
    expect(selectFarm(m, "c")).toBeNull();
    expect(selectFarm(m, "b")).toBe(m[1]);
    expect(selectFarm([m[0]])).toBe(m[0]);
    expect(selectFarm([])).toBeNull();
  });
});
