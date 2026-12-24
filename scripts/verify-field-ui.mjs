// Recorrido manual automatizado en DEMOSTRACIÓN. No escribe datos reales.
import { chromium } from "../.tools/field-qa/node_modules/playwright/index.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = process.env.FIELD_PREVIEW_URL ?? "http://localhost:3040";
await mkdir(".tools/field-qa/screenshots", { recursive: true });
try {
  await page.goto(`${base}/planes`);
  await page.getByRole("heading", { name: "Planes", exact: true }).waitFor();
  await page.getByRole("link", { name: "Nuevo plan", exact: true }).click();
  await page.getByRole("button", { name: /Empezar de cero/ }).click();
  await page.getByLabel("Nombre del nuevo plan").fill("Plan Pablo Test");
  await page.getByRole("button", { name: "Crear plan", exact: true }).click();
  await page
    .getByRole("heading", { name: "Editar plan", exact: true })
    .waitFor();
  async function add(name, day, inputs = false) {
    await page.getByRole("button", { name: "Actividad", exact: true }).click();
    const dialog = page.getByRole("dialog").last();
    await dialog
      .getByRole("button", {
        name: day <= 0 ? "Preparación" : "Vegetativo",
        exact: true,
      })
      .click();
    await dialog.getByLabel("Nombre de la actividad").fill(name);
    await dialog.getByLabel("Días desde la siembra (DDS)").fill(String(day));
    if (inputs) {
      await dialog.getByRole("button", { name: "Sí", exact: true }).click();
      await dialog
        .getByRole("button", { name: "Agregar insumo", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .last()
        .getByRole("button", { name: /Mirador 25 SC/ })
        .click();
      await dialog.getByLabel("Dosis", { exact: true }).fill("200");
      assert.match(await dialog.innerText(), /200 cc/);
      assert.match(await dialog.innerText(), /100 cc/);
    }
    await dialog
      .getByRole("button", { name: "Guardar actividad", exact: true })
      .click();
  }
  await add("Rastra", -30);
  await add("Siembra", 0);
  await add("Atomizo 1", 20, true);
  await page
    .getByRole("button", { name: "Guardar versión", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Plan Pablo Test", exact: true })
    .waitFor();
  console.log(
    "OK plan creado, actividades cronológicas e insumo con calculadora 200/100 cc.",
  );
  await page
    .getByRole("navigation", { name: "Navegación principal móvil" })
    .getByRole("link", { name: "Finca", exact: true })
    .click();
  await page.getByRole("link", { name: "Nuevo lote", exact: true }).click();
  await page.getByLabel("Nombre del lote").fill("Lote Test");
  await page.getByLabel("Fecha estimada de siembra").fill("2026-05-24");
  await page
    .getByLabel("Plan", { exact: true })
    .selectOption({ label: "Plan Pablo Test · v2" });
  await page.getByLabel("Área (hectáreas)").fill("0.30");
  await page.getByRole("button", { name: "Crear lote", exact: true }).click();
  await page.getByRole("heading", { name: "Lote Test", exact: true }).waitFor();
  const rastra = page.locator("article.timeline-card").filter({
    has: page.getByRole("heading", { name: "Rastra", exact: true }),
  });
  assert.match(await rastra.innerText(), /24 abr/);
  const siembra = page.locator("article.timeline-card").filter({
    has: page.getByRole("heading", { name: "Siembra", exact: true }),
  });
  assert.match(await siembra.innerText(), /24 may/);
  const atomizo = page.locator("article.timeline-card").filter({
    has: page.getByRole("heading", { name: "Atomizo 1", exact: true }),
  });
  assert.match(await atomizo.innerText(), /13 jun/);
  await atomizo.getByRole("button", { name: "Registrar", exact: true }).click();
  let dialog = page.getByRole("dialog").last();
  await dialog.getByRole("button", { name: "Otra fecha", exact: true }).click();
  await dialog.getByLabel("Fecha real", { exact: true }).fill("2026-06-15");
  await dialog
    .getByRole("button", { name: "Guardar fecha", exact: true })
    .click();
  await dialog
    .getByRole("heading", { name: "Actividad registrada", exact: true })
    .waitFor();
  assert.match(await dialog.innerText(), /\+2 días/);
  await dialog.getByRole("button", { name: "Listo", exact: true }).click();
  assert.match(await atomizo.innerText(), /\+2 días/);
  await page.screenshot({
    path: ".tools/field-qa/screenshots/lote-mobile.png",
    fullPage: true,
  });
  console.log(
    "OK lote 0.30 ha, D-30/D0/D+20 y ejecución 15 junio con desviación +2 días.",
  );
  await page
    .getByRole("button", { name: "Actividad adicional", exact: true })
    .click();
  dialog = page.getByRole("dialog").last();
  await dialog
    .getByLabel("Nombre de la actividad")
    .fill("Aplicación correctiva");
  await dialog
    .getByRole("button", { name: "Guardar actividad", exact: true })
    .click();
  dialog = page.getByRole("dialog").last();
  await dialog.getByLabel("Fecha real", { exact: true }).fill("2026-06-16");
  await dialog
    .getByRole("button", { name: "Registrar actividad", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Aplicación correctiva", exact: true })
    .waitFor();
  const snapshot = await page.evaluate(() =>
    JSON.parse(
      localStorage.getItem(
        localStorage.getItem("yucaapp-active")
          ? `yucaapp-field:${JSON.parse(localStorage.getItem("yucaapp-active"))[0]}:${JSON.parse(localStorage.getItem("yucaapp-active"))[1]}`
          : "",
      ),
    ),
  );
  const plan = snapshot.plans
    .filter((p) => p.name === "Plan Pablo Test")
    .sort((a, b) => b.version - a.version)[0];
  assert.equal(plan.activities.length, 3);
  const lot = snapshot.lots.find((l) => l.name === "Lote Test");
  assert.equal(lot.activities.filter((a) => a.extra).length, 1);
  console.log(
    "OK actividad adicional solo en el lote; el plan conserva sus 3 actividades.",
  );
  // Verificar clonación y aislamiento de la copia desde la interfaz.
  await page.goto(`${base}/planes/nuevo`);
  await page.getByRole("button", { name: /Usar un plan existente/ }).click();
  await page
    .getByLabel("Plan para copiar")
    .selectOption({ label: "Plan Pablo Test · v2" });
  await page.getByLabel("Nombre del nuevo plan").fill("Copia Test");
  await page.getByRole("button", { name: "Crear plan", exact: true }).click();
  await page
    .getByRole("heading", { name: "Editar plan", exact: true })
    .waitFor();
  assert.equal(await page.locator("article.timeline-card").count(), 3);
  await page
    .getByRole("button", { name: "Guardar versión", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Copia Test", exact: true })
    .waitFor();
  console.log("OK clonación por UI.");
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ["hoy", "finca", "planes"]) {
      await page.goto(`${base}/${route}`);
      await page.locator("h1").waitFor();
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      );
      assert.ok(fits, `Overflow ${route} a ${width}px`);
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /₡|presupuesto|costo por|Precio total|Gastos/i,
      );
      if (width === 390 || width === 1280)
        await page.screenshot({
          path: `.tools/field-qa/screenshots/${route}-${width}.png`,
          fullPage: true,
        });
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "UI OK: escenario completo, 3 áreas, 320/390/768/1280 px, sin costos ni errores de React.",
  );
  // Ensayo de cola con una sesión simulada; todas las peticiones quedan interceptadas localmente.
  let fake = await page.evaluate(() =>
    JSON.parse(localStorage.getItem(`yucaapp-field:${JSON.parse(localStorage.getItem("yucaapp-active"))[0]}:${JSON.parse(localStorage.getItem("yucaapp-active"))[1]}`)),
  );
  fake = {
    ...fake,
    demo: false,
    actorId: "demo",
    organizationId: fake.organizationId,
  };
  let sent = 0;
  await context.route("**/api/field", async (route) => {
    if (route.request().method() === "POST") {
      const command = route.request().postDataJSON();
      sent++;
      const target = fake.lots
        .find((l) => l.id === command.lotId)
        ?.activities.find((a) => a.id === command.activityId);
      if (
        target &&
        !target.executions.some((e) => e.id === command.execution.id)
      )
        target.executions.push(command.execution);
      await route.fulfill({ json: { id: command.execution.id } });
    } else await route.fulfill({ json: fake });
  });
  await page.evaluate((state) => {
    localStorage.setItem(
      "yucaapp-active",
      JSON.stringify([state.actorId, state.organizationId]),
    );
    localStorage.setItem(
      `yucaapp-field:${state.actorId}:${state.organizationId}`,
      JSON.stringify(state),
    );
  }, fake);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/offline`);
  await page.getByRole("heading", { name: "Hoy", exact: true }).waitFor();
  await context.setOffline(true);
  await page
    .getByRole("navigation", { name: "Navegación principal móvil" })
    .getByRole("link", { name: "Finca", exact: true })
    .click();
  await page.getByRole("heading", { name: "Mi finca", exact: true }).waitFor();
  await page
    .getByRole("link")
    .filter({ has: page.getByRole("heading", { name: "Lote 1", exact: true }) })
    .click();
  await page.getByRole("heading", { name: "Lote 1", exact: true }).waitFor();
  const offlineActivity = page.locator("article.timeline-card").filter({
    has: page.getByRole("heading", { name: "Atomizo 1", exact: true }),
  });
  await offlineActivity
    .getByRole("button", { name: "Registrar", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Sí, hoy", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("heading", { name: "Actividad registrada", exact: true })
    .waitFor();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Listo", exact: true })
    .click();
  assert.match(
    await page.locator(".sync-label").innerText(),
    /pendiente.*sincronizar/,
  );
  if (process.env.FIELD_TEST_RELOAD === "1") {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Lote 1", exact: true }).waitFor();
    await page.waitForFunction(() =>
      /pendiente.*sincronizar/.test(
        document.querySelector(".sync-label")?.textContent ?? "",
      ),
    );
    assert.match(
      await page.locator(".sync-label").innerText(),
      /pendiente.*sincronizar/,
    );
    console.log(
      "PWA OK: recarga completa sin señal conserva lote y registro pendiente.",
    );
  }
  await context.setOffline(false);
  await page.waitForFunction(
    () =>
      document.querySelector(".sync-label")?.textContent?.trim() ===
      "Sincronizado",
  );
  assert.equal(sent, 1);
  console.log(
    "OFFLINE OK: lotes recientes, navegación, registro en cola, recuperación de red y envío único por sesión simulada.",
  );
} catch (error) {
  console.error({
    url: page.url(),
    errors,
    body: (await page.locator("body").innerText()).slice(0, 5000),
  });
  await page.screenshot({
    path: ".tools/field-qa/screenshots/failure.png",
    fullPage: true,
  });
  throw error;
} finally {
  await browser.close();
}
