import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  // La app publicada usa por defecto el servidor de IA real; las pruebas E2E parten
  // sin servidor (salvo que guarden uno) y nunca llaman al Worker publicado.
  await page.addInitScript(() => {
    if (localStorage.getItem("trazo-base.proxy") === null)
      localStorage.setItem("trazo-base.proxy", "sin-servidor");
  });
  await page.route(
    "https://trazo-base-proxy.neptali-tattoo.workers.dev/**",
    (route) => route.abort(),
  );
  await page.goto("./");
});
test("Recorrido local y recuperación de los nueve pasos", async ({
  page,
  isMobile,
}) => {
  const cards = page.locator(".card");
  await expect(cards).toHaveCount(6);
  if (isMobile) {
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll("*")]
          .filter((el) =>
            ["fixed", "sticky"].includes(getComputedStyle(el).position),
          )
          .some((el) => {
            const a = el.getBoundingClientRect();
            return [...document.querySelectorAll(".card")].some((card) => {
              const b = card.getBoundingClientRect();
              return (
                a.bottom > b.top &&
                a.top < b.bottom &&
                a.left < b.right &&
                a.right > b.left
              );
            });
          }),
      ),
    ).toBe(false);
  }
  await page.getByText("Rostro masculino").click();
  await page.getByText("Foto de ejemplo").click();
  await page.getByText("Generar paso a paso").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await page.getByLabel("Siguiente").click();
  await expect(page.getByText("Paso 2 de 9")).toBeVisible();
  await page.getByLabel("Anterior").click();
  await page.getByRole("slider").press("End");
  await expect(page.getByText("Paso 9 de 9")).toBeVisible();
  await page.getByRole("button", { name: "Foto original" }).click();
  await page.getByLabel("Opacidad de la foto").press("ArrowRight");
  await expect(page.getByAltText("Foto original")).toHaveCSS("opacity", "0.51");
  await page.getByRole("button", { name: "Foto original" }).click();
  await expect(page.getByAltText("Foto original")).toHaveCount(0);
  await page.getByText("Vista vertical", { exact: false }).click();
  await expect(page.locator("figure")).toHaveCount(9);
  await page.reload();
  await page.getByLabel("Mis dibujos").click();
  await page.getByRole("dialog").getByText("Rostro masculino").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
});
test("Tienda, cobro de la demo y devolución ante un fallo", async ({
  page,
}) => {
  await page.getByText("0 monedas").click();
  await expect(page.getByText("Modo pruebas")).toBeVisible();
  await expect(page.locator("dialog .option")).toHaveCount(4);
  await page.getByLabel("Cerrar").click();
  await page.getByRole("button", { name: /Manos/ }).click();
  await page.getByText("IA paso a paso").click();
  const create = page.getByText("Generar paso a paso");
  await create.click();
  await page.getByText("8 monedas", { exact: false }).first().click();
  await create.click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await expect(page.getByText("7 monedas")).toBeVisible();
  await page.getByText("Cambiar foto").click();
  await page.getByLabel("Ajustes").click();
  await page.getByText("Simular fallo", { exact: false }).click();
  await page.getByLabel("Cerrar").click();
  await create.click();
  await expect(page.getByRole("alert")).toContainText("Se devolvió 1 moneda");
  await expect(page.getByText("7 monedas")).toBeVisible();
});
test("Compara dos proveedores simulados sin llamadas externas", async ({
  page,
}) => {
  const external: string[] = [];
  await page.route("https://**", (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  await page.getByLabel("Ajustes").click();
  await page.getByText("Comparar modelos (Lab API)").click();
  await page.getByLabel("Categoría").selectOption("botanical");
  await page.getByRole("checkbox", { name: /OpenAI/ }).check();
  await page.getByRole("checkbox", { name: "Local" }).uncheck();
  await page
    .getByRole("button", { name: "Comparar modelos", exact: true })
    .click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("slider").press("ArrowRight");
  await expect(page.locator('.results img[alt$="paso 2"]')).toHaveCount(2);
  await expect(page.locator("tbody")).toContainText("gpt-image-2.6-flare");
  expect(external).toEqual([]);
});
test("Recarga sin conexión y genera otro ejemplo", async ({
  page,
  context,
}) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: /Paisajes/ }).click();
  await page.getByText("Generar paso a paso").click();
  await expect(
    page.getByText("Marca la línea del horizonte con un trazo ligero."),
  ).toBeVisible();
});

test("Barrido y Foto original comparan el paso con la foto", async ({
  page,
  isMobile,
}) => {
  await page.getByText("Rostro masculino").click();
  await page.getByText("Generar paso a paso").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await page.getByRole("slider", { name: "Paso" }).press("End");
  const wipe = page.getByRole("button", { name: "Barrido" });
  const original = page.getByRole("button", { name: "Foto original" });
  await expect(page.getByAltText("Foto original")).toHaveCount(0);

  // Barrido: cortina vertical arrastrable con ratón o dedo.
  await wipe.click();
  await expect(wipe).toHaveAttribute("aria-pressed", "true");
  const curtain = page.getByRole("slider", { name: "Barrido de comparación" });
  await expect(curtain).toHaveAttribute("aria-valuenow", "50");
  const sheet = page.locator(".sheet");
  const box = (await sheet.boundingBox())!;
  const y = box.y + box.height / 2;
  if (isMobile) {
    const cdp = await page
      .context()
      .newCDPSession(page)
      .catch(() => null);
    if (cdp) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: box.x + box.width / 2, y }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: box.x + box.width * 0.75, y }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } else {
      await page.mouse.move(box.x + box.width / 2, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.75, y, { steps: 5 });
      await page.mouse.up();
    }
  } else {
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, y, { steps: 5 });
    await page.mouse.up();
  }
  const dragged = Number(await curtain.getAttribute("aria-valuenow"));
  expect(dragged).toBeGreaterThanOrEqual(70);
  expect(dragged).toBeLessThanOrEqual(80);
  await expect(page.getByAltText("Foto original")).toHaveCSS(
    "clip-path",
    `inset(0px ${100 - dragged}% 0px 0px)`,
  );
  await curtain.focus();
  await curtain.press("Home");
  await expect(curtain).toHaveAttribute("aria-valuenow", "0");
  await curtain.press("ArrowRight");
  await expect(curtain).toHaveAttribute("aria-valuenow", "5");

  // Foto original: un toque deja la foto superpuesta con su opacidad.
  await original.click();
  await expect(wipe).toHaveAttribute("aria-pressed", "false");
  await expect(original).toHaveAttribute("aria-pressed", "true");
  await expect(curtain).toHaveCount(0);
  await expect(page.getByLabel("Opacidad de la foto")).toBeVisible();
  await expect(page.getByAltText("Foto original")).toHaveCSS("opacity", "0.5");
  await original.click();
  await expect(page.getByAltText("Foto original")).toHaveCount(0);

  // Mantener pulsado muestra la foto completa solo mientras se presiona.
  const b = (await original.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await expect(page.getByAltText("Foto original")).toHaveCSS("opacity", "1");
  await page.waitForTimeout(550);
  await page.mouse.up();
  await expect(page.getByAltText("Foto original")).toHaveCount(0);
  await expect(original).toHaveAttribute("aria-pressed", "false");

  // Sin desbordes horizontales en móvil ni iPad.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

// HTTP local: el WebKit de pruebas de este equipo no tiene TLS, y el proxy admite http en localhost.
const proxyUrl = "http://127.0.0.1:8787";
async function saveProxy(page: import("@playwright/test").Page, code = "") {
  await page.getByLabel("Ajustes").click();
  await page.getByLabel("URL del servidor de IA").fill(proxyUrl + "/");
  if (code) await page.getByLabel("Código de acceso beta").fill(code);
  await page.getByRole("button", { name: "Guardar servidor" }).click();
  await expect(page.getByRole("status")).toContainText("Servidor guardado");
  await page.getByLabel("Cerrar").click();
}
async function buyAndGenerate(page: import("@playwright/test").Page) {
  const create = page.getByText("Generar paso a paso");
  await create.click();
  await page.getByText("8 monedas", { exact: false }).first().click();
  await create.click();
}
test("El proxy genera la lámina con IA y muestra su insignia", async ({
  page,
}) => {
  const calls: {
    url: string;
    access: string | undefined;
    body: { photo: string; prompt: string; provider: string };
  }[] = [];
  page.on("request", (req) => {
    if (req.url() === proxyUrl + "/api/generate" && req.method() === "POST")
      calls.push({
        url: req.url(),
        access: req.headers()["x-trazo-access"],
        body: req.postDataJSON(),
      });
  });
  await saveProxy(page, "codigo-beta");
  await page.reload();
  await page.getByRole("button", { name: /Rostro masculino/ }).click();
  await page.getByText("IA paso a paso").click();
  await expect(
    page.getByText("Servidor de IA · IA · Nano Banana 3"),
  ).toBeVisible();
  await buyAndGenerate(page);
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await expect(page.locator(".viewer > p")).toHaveText("IA · Nano Banana 3");
  expect(calls).toHaveLength(1);
  expect(calls[0].access).toBe("codigo-beta");
  expect(calls[0].body.provider).toBe("fal");
  expect(calls[0].body.photo.startsWith("data:image/jpeg")).toBe(true);
  expect(calls[0].body.prompt).toContain(
    "boceto hecho a mano por un estudiante de dibujo",
  );
  // Vista local sigue disponible aunque haya servidor.
  await page.getByText("Cambiar foto").click();
  await page.getByText("Vista local").click();
  await page.getByText("Generar paso a paso").click();
  await expect(page.locator(".viewer > p")).toHaveText("Vista local");
  expect(calls).toHaveLength(1);
});
test("Sin proxy la IA sigue en demo local y un error del proxy se explica", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (req) => {
    if (req.url().startsWith(proxyUrl)) external.push(req.url());
  });
  await page.getByRole("button", { name: /Manos/ }).click();
  await page.getByText("IA paso a paso").click();
  await expect(
    page.getByText("Demo sin clave · Simulación local"),
  ).toBeVisible();
  await page.getByLabel("Ajustes").click();
  await page
    .getByLabel("URL del servidor de IA")
    .fill("http://inseguro.example");
  await page.getByRole("button", { name: "Guardar servidor" }).click();
  await expect(page.getByRole("status")).toContainText("https://");
  await page.getByLabel("Cerrar").click();
  await buyAndGenerate(page);
  await expect(page.locator(".viewer > p")).toHaveText("fal.ai · Demo");
  expect(external).toEqual([]);
  await page.getByText("Cambiar foto").click();
  await saveProxy(page, "codigo-incorrecto");
  await page.getByText("Generar paso a paso").click();
  await expect(page.getByRole("alert")).toContainText("Se devolvió 1 moneda");
  await expect(page.getByRole("alert")).toContainText(
    "Error 401: El código de acceso beta no es correcto",
  );
  expect(external).toContain(proxyUrl + "/api/generate");
});
