// Pruebas UI con transporte Auth simulado. NO envía emails ni crea cuentas reales.
import { chromium } from "../.tools/field-qa/node_modules/playwright/index.mjs";
import assert from "node:assert/strict";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = process.env.FIELD_PREVIEW_URL ?? "http://localhost:3040";
let recoveryRedirect = "";
let signup = 0;
await context.route("**/auth/v1/**", async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith("/recover")) {
    recoveryRedirect = url.searchParams.get("redirect_to");
    return route.fulfill({ json: {} });
  }
  if (url.pathname.endsWith("/signup")) {
    signup++;
    return route.fulfill({
      json: {
        user: {id: "user-test",
        email: "productor@example.test",
        identities: [],
        aud: "authenticated",
        created_at: new Date().toISOString(),
        },session:null,
      },
    });
  }
  return route.fulfill({
    status: 401,
    json: { message: "Invalid token", error_code: "bad_jwt" },
  });
});
try {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      "/acceso",
      "/auth/registro",
      "/auth/recuperar",
      "/auth/update-password?invalid=1",
    ]) {
      await page.goto(base + path);
      await page.locator("h1").waitFor();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${path} ${width}`,
      );
    }
  }
  await page.goto(base + "/acceso");
  await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
  await page.getByLabel("Correo electrónico").fill("productor@example.test");
  await page.getByRole("button", { name: "Enviar enlace" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Si el correo está registrado" })
    .waitFor();
  assert.equal(recoveryRedirect, base + "/auth/update-password");
  console.log('AUTH: solicitud de recuperación correcta');
  await page.goto(base + "/auth/registro");
  await page.getByLabel("Nombre", { exact: true }).fill("Productor");
  await page.getByLabel("Correo electrónico").fill("productor@example.test");
  await page
    .getByLabel("Nueva contraseña", { exact: true })
    .fill("PruebaSegura!23");
  await page.getByLabel("Confirmar contraseña").fill("NoCoincide23");
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "no coinciden" }).waitFor();
  assert.equal(signup, 0);
  await page.getByLabel("Confirmar contraseña").fill("PruebaSegura!23");
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Revisa tu correo" })
    .waitFor();
  assert.equal(signup, 1);
  console.log('AUTH: registro y confirmación correctos');
  await page.goto(base + "/auth/update-password?invalid=1");
  await page
    .getByRole("status")
    .filter({ hasText: "inválido o venció" })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Guardar contraseña" }).count(),
    0,
  );
  // Offline cache aislada: las dos fincas y cuentas nunca comparten clave.
  console.log('AUTH: enlace inválido rechazado');
  await page.goto(base + "/hoy");
  await page.locator(".sync-label").waitFor();
  await page.evaluate(() => {
    const state = JSON.parse(
      localStorage.getItem(
        `yucaapp-field:${JSON.parse(localStorage.getItem("yucaapp-active"))[0]}:${JSON.parse(localStorage.getItem("yucaapp-active"))[1]}`,
      ),
    );
    const a = {
      ...state,
      actorId: "a",
      organizationId: "farm1",
      lots: [{ ...state.lots[0], name: "Sólo finca A" }],
    };
    const b = {
      ...state,
      actorId: "a",
      organizationId: "farm2",
      lots: [{ ...state.lots[0], name: "Sólo finca B" }],
    };
    localStorage.setItem("yucaapp-field:a:farm1", JSON.stringify(a));
    localStorage.setItem("yucaapp-field:a:farm2", JSON.stringify(b));
    localStorage.setItem("yucaapp-active", JSON.stringify(["a", "farm2"]));
  });
  await page.goto(base + "/offline");
  await page.setViewportSize({width:390,height:844});
  await context.setOffline(true);
  await page
    .getByRole("navigation", { name: "Navegación principal móvil" })
    .getByRole("link", { name: "Finca", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Sólo finca B", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("heading", { name: "Sólo finca A", exact: true })
      .count(),
    0,
  );
  await context.setOffline(false);
  await page.goto(base + "/acceso");
  await page.getByLabel("Correo", { exact: true }).fill("nuevo@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("PruebaSegura!23");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "No pudimos ingresar" })
    .waitFor();
  assert.equal(
    await page.evaluate(
      () =>
        Object.keys(localStorage).filter((k) => k.startsWith("yucaapp-field:"))
          .length,
    ),
    0,
  );
  assert.deepEqual(errors, []);
  console.log(
    "AUTH UI OK: 320/390/1280px, recovery URL, signup con confirmación, validación y enlace inválido; caché aislada por finca y limpiada en login. Transporte de correo simulado, sin prueba de entrega real.",
  );
} catch(error){console.error({url:page.url(),body:await page.locator('body').innerText(),errors,signup});throw error;} finally {
  await browser.close();
}
