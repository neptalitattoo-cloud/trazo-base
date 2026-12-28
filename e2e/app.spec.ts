import { test, expect, type Page } from "@playwright/test";
import { createCanvas } from "@napi-rs/canvas";

const createLabel = "Crear mi dibujo paso a paso";
const localLabel = "Dibujar gratis sin conexión";

async function advanced(page: Page) {
  await page.getByLabel("Ajustes").click();
  await page.getByText("Opciones avanzadas").click();
}
async function checkFlow(page: Page) {
  await expect(page.locator("body")).not.toContainText(
    /\b(IA|modelo|proveedor|API|proxy|prompt|lab|gemini|openai|nano banana|fal\.ai)\b/i,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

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
  await checkFlow(page);
  await expect(page.locator(".grid .card")).toHaveText([
    /^Rostros/,
    /^Partes del cuerpo/,
    /^Animales/,
    /^Paisajes/,
    /^Flores y plantas/,
    /^Objetos/,
  ]);
  await expect
    .poll(() =>
      cards
        .locator("img")
        .evaluateAll((imgs) =>
          imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0),
        ),
    )
    .toBe(true);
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
  await page.getByText("Rostros").click();
  await checkFlow(page);
  await page.getByText("Foto de ejemplo").click();
  await page.getByText(localLabel).click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await checkFlow(page);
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
  await checkFlow(page);
  await page.getByRole("dialog").getByText("Rostros").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
});
test("Tienda, cobro de la demo y devolución ante un fallo", async ({
  page,
}) => {
  await page.getByText("0 monedas").click();
  await expect(page.getByText("Modo pruebas")).toBeVisible();
  await expect(page.locator("dialog .option")).toHaveCount(4);
  await page.getByLabel("Cerrar").click();
  await page.getByRole("button", { name: /Partes del cuerpo/ }).click();
  const create = page.getByText(createLabel);
  await create.click();
  await page.getByText("8 monedas", { exact: false }).first().click();
  await create.click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await expect(page.getByText("7 monedas")).toBeVisible();
  await page.getByLabel("Cambiar foto").click();
  await advanced(page);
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
  await advanced(page);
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
  // Una copia antigua de index.html no debe ganar cuando hay red.
  await page.evaluate(async () => {
    const cache = await caches.open(
      (await caches.keys()).find((k) => k.startsWith("trazo-"))!,
    );
    await cache.put(
      "./index.html",
      new Response("<h1>Antigua</h1>", {
        headers: { "Content-Type": "text/html" },
      }),
    );
  });
  await page.reload();
  await expect(page.getByText("Rostros")).toBeVisible();
  expect(
    await page.evaluate(async () => (await fetch("./index.html")).text()),
  ).toContain('id="root"');
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: /Paisajes/ }).click();
  await page.getByText(/Gratis · Tu foto/).waitFor();
  await page.getByText(createLabel).click();
  await expect(
    page.getByText("Marca la línea del horizonte con un trazo ligero."),
  ).toBeVisible();
});

async function checkViewerWidth(page: Page) {
  await checkFlow(page);
  const clipped = await page
    .locator(
      ".viewer, .sheet, .tag, .comparison, .viewer button, .viewer input",
    )
    .evaluateAll(
      (els, width) =>
        els
          .filter((el) => {
            const box = el.getBoundingClientRect();
            return (
              box.left < 0 ||
              box.right > width ||
              (el.matches("button, .tag") && el.scrollWidth > el.clientWidth)
            );
          })
          .map((el) => el.className || el.textContent),
      page.viewportSize()!.width,
    );
  expect(clipped).toEqual([]);
}

// Mide las dos capas en fracciones del dibujo para comparar vistas de distinto tamaño.
async function alignments(page: Page) {
  return page.locator(".sheet").evaluateAll((sheets) =>
    sheets.map((sheet) => {
      const [drawing, photo] = [...sheet.querySelectorAll("img")].map((img) =>
        img.getBoundingClientRect(),
      );
      return {
        zoom: photo.width / drawing.width,
        x:
          (photo.left + photo.right - drawing.left - drawing.right) /
          (2 * drawing.width),
        y:
          (photo.top + photo.bottom - drawing.top - drawing.bottom) /
          (2 * drawing.height),
      };
    }),
  );
}

type TouchPoint = { x: number; y: number; id?: number };

async function touchGesture(
  page: Page,
  start: TouchPoint[],
  end: TouchPoint[],
) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: start,
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: end,
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
}

function pinch(page: Page, x: number, y: number, from: number, to: number) {
  const fingers = (d: number) => [
    { x: x - d, y, id: 1 },
    { x: x + d, y, id: 2 },
  ];
  return touchGesture(page, fingers(from), fingers(to));
}

async function dragSheet(page: Page, touch: boolean, dx: number, dy = 0) {
  const box = (await page.locator(".sheet").first().boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const end = { x: x + dx * box.width, y: y + dy * box.height };
  if (touch) {
    await touchGesture(page, [{ x, y }], [end]);
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 5 });
    await page.mouse.up();
  }
}

test("Ajustar foto conserva la referencia en los nueve pasos y la reinicia en otro dibujo", async ({
  page,
  isMobile,
  browserName,
}) => {
  await page.getByText("Rostros").click();
  await page.getByText(localLabel).click();
  const adjust = page.getByRole("button", { name: "Ajustar foto" });
  const done = page.getByRole("button", { name: "Listo" });
  const original = page.getByRole("button", { name: "Foto original" });
  const photo = page.getByAltText("Foto original");
  const zoom = page.getByRole("slider", { name: "Zoom" });
  const opacity = page.getByLabel("Opacidad de la foto");
  const centered = [{ zoom: 1, x: 0, y: 0 }];

  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await expect(adjust).toHaveCount(0);
  await original.press("Enter");
  await opacity.fill("80");
  await adjust.click();
  await expect(zoom).toHaveValue("100");
  await expect(photo).toHaveCSS("opacity", "0.4");
  await expect(page.locator(".sheet")).toHaveCSS("touch-action", "none");
  await zoom.press("Home");
  await expect(zoom).toHaveValue("50");
  expect((await alignments(page))[0].zoom).toBeCloseTo(0.5);
  await zoom.press("End");
  await expect(zoom).toHaveValue("200");
  const sketch = page.getByAltText("Dibujo del paso 1");
  const before = await sketch.boundingBox();
  const touch = isMobile && browserName === "chromium";
  await dragSheet(page, touch, 0.1, -0.07);
  const [moved] = await alignments(page);
  expect(moved.zoom).toBeCloseTo(2);
  expect(moved.x).toBeCloseTo(0.1);
  expect(moved.y).toBeCloseTo(-0.07);
  expect(await sketch.boundingBox()).toEqual(before);
  await checkViewerWidth(page);
  await page.getByRole("button", { name: "Centrar" }).click();
  await expect(zoom).toHaveValue("100");
  expect(await alignments(page)).toEqual(centered);

  await zoom.fill("85");
  await dragSheet(page, touch, -0.08, 0.06);
  await done.click();
  await expect(opacity).toHaveValue("80");
  await expect(photo).toHaveCSS("opacity", "0.8");
  await expect(page.locator(".sheet")).toHaveCSS("touch-action", "auto");
  await checkViewerWidth(page);
  await page.getByRole("slider", { name: "Paso", exact: true }).press("End");
  await expect(page.getByAltText("Dibujo del paso 9")).toBeVisible();
  const [last] = await alignments(page);
  expect(last.zoom).toBeCloseTo(0.85);
  expect(last.x).toBeCloseTo(-0.08);
  expect(last.y).toBeCloseTo(0.06);
  await page.getByRole("button", { name: "Vista vertical" }).click();
  await expect(photo).toHaveCount(9);
  for (const a of await alignments(page)) {
    expect(a.zoom).toBeCloseTo(last.zoom);
    expect(a.x).toBeCloseTo(last.x);
    expect(a.y).toBeCloseTo(last.y);
  }
  await checkViewerWidth(page);
  await adjust.click();
  await expect(zoom).toHaveValue("85");
  await page.getByLabel(/Mover la foto/).press("ArrowRight");
  await done.click();
  await expect(photo).toHaveCount(9);
  expect((await alignments(page))[8].x).toBeGreaterThan(last.x);

  await page.getByLabel("Cambiar tema").click();
  await page.getByText("Partes del cuerpo").click();
  await page.getByText(localLabel).click();
  await original.click();
  expect(await alignments(page)).toEqual(centered);
});

test("El ajuste en Barrido admite pellizco y devuelve el control a la cortina sin recortes", async ({
  page,
  isMobile,
  browserName,
}) => {
  // También probamos el motor de Safari con las dimensiones del teléfono.
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("Partes del cuerpo").click();
  await page.getByText(localLabel).click();
  await page.getByRole("button", { name: "Barrido" }).click();
  const curtain = page.getByRole("slider", { name: "Barrido de comparación" });
  await expect(page.locator(".tag")).toHaveText(["Foto", "Dibujo"]);
  await expect(page.locator(".compare button")).toHaveCount(3);
  await checkViewerWidth(page);
  await page.getByRole("button", { name: "Ajustar foto" }).click();
  await expect(curtain).toHaveCount(0);
  const zoom = page.getByRole("slider", { name: "Zoom" });
  const touch = isMobile && browserName === "chromium";
  if (touch) {
    const box = (await page.locator(".sheet").boundingBox())!;
    await pinch(page, box.x + box.width / 2, box.y + box.height / 2, 40, 60);
    await expect(zoom).toHaveValue("150");
    expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
  } else await zoom.fill("150");
  await dragSheet(page, touch, 0.12, -0.09);
  await checkViewerWidth(page);
  const [aligned] = await alignments(page);
  expect(aligned.zoom).toBeCloseTo(1.5);
  expect(aligned.x).toBeCloseTo(0.12);
  expect(aligned.y).toBeCloseTo(-0.09);
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(curtain).toHaveAttribute("aria-valuenow", "50");
  await expect(page.locator(".sheet")).toHaveCSS("touch-action", "pan-y");
  await dragSheet(page, touch, 0.25);
  await expect(curtain).toHaveAttribute("aria-valuenow", "75");
  const mask = page.locator(".overlay");
  await expect(mask).toHaveCSS("clip-path", "inset(0px 25% 0px 0px)");
  expect(await mask.boundingBox()).toEqual(
    await page.getByAltText("Dibujo del paso 1").boundingBox(),
  );
  expect(await alignments(page)).toEqual([aligned]);
  await checkViewerWidth(page);
  await page.getByRole("button", { name: "Foto original" }).click();
  await expect(mask).toHaveCSS("clip-path", "none");
  expect(await alignments(page)).toEqual([aligned]);

  if (touch) {
    await page.getByRole("button", { name: "Barrido" }).click();
    await page.getByRole("button", { name: "Vista vertical" }).click();
    const top = await page.evaluate(() => window.scrollY);
    await dragSheet(page, true, 0, -0.3);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(top);
    await expect(curtain.first()).toHaveAttribute("aria-valuenow", "75");
  }
});

test("Barrido y Foto original comparan el paso con la foto", async ({
  page,
  isMobile,
  browserName,
}) => {
  await page.getByText("Rostros").click();
  await page.getByText(localLabel).click();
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
  await dragSheet(page, isMobile && browserName === "chromium", 0.25);
  const dragged = Number(await curtain.getAttribute("aria-valuenow"));
  expect(dragged).toBeGreaterThanOrEqual(70);
  expect(dragged).toBeLessThanOrEqual(80);
  await expect(page.locator(".overlay")).toHaveCSS(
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
async function saveProxy(page: Page, code = "") {
  await advanced(page);
  await page.getByLabel("URL del servidor de IA").fill(proxyUrl + "/");
  if (code) await page.getByLabel("Código de acceso beta").fill(code);
  await page.getByRole("button", { name: "Guardar servidor" }).click();
  await expect(page.getByRole("status")).toContainText("Servidor guardado");
  await page.getByLabel("Cerrar").click();
}
async function buyAndGenerate(page: Page) {
  const create = page.getByText(createLabel);
  await create.click();
  await page.getByText("8 monedas", { exact: false }).first().click();
  await create.click();
}
test("El servidor recibe el código y la foto sin mostrar datos técnicos en el visor", async ({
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
  await page.getByRole("button", { name: /Rostros/ }).click();
  await expect(page.getByText(/Se enviará tu foto/)).toBeVisible();
  await buyAndGenerate(page);
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await checkFlow(page);
  expect(calls).toHaveLength(1);
  expect(calls[0].access).toBe("codigo-beta");
  expect(calls[0].body.provider).toBe("fal");
  expect(calls[0].body.photo.startsWith("data:image/jpeg")).toBe(true);
  expect(calls[0].body.prompt).toContain(
    "boceto hecho a mano por un estudiante de dibujo",
  );
  // Vista local sigue disponible aunque haya servidor.
  await page.getByLabel("Cambiar foto").click();
  await page.getByText(localLabel).click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await checkFlow(page);
  expect(calls).toHaveLength(1);
});
test("Sin proxy la IA sigue en demo local y un error del proxy se explica", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (req) => {
    if (req.url().startsWith(proxyUrl)) external.push(req.url());
  });
  await page.getByRole("button", { name: /Partes del cuerpo/ }).click();
  await expect(page.getByText(/Prueba en este dispositivo/)).toBeVisible();
  await advanced(page);
  await page
    .getByLabel("URL del servidor de IA")
    .fill("http://inseguro.example");
  await page.getByRole("button", { name: "Guardar servidor" }).click();
  await expect(page.getByRole("status")).toContainText("https://");
  await page.getByLabel("Cerrar").click();
  await buyAndGenerate(page);
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await checkFlow(page);
  expect(external).toEqual([]);
  await page.getByLabel("Cambiar foto").click();
  await saveProxy(page, "codigo-incorrecto");
  await page.getByText(createLabel).click();
  await expect(page.getByRole("alert")).toContainText("Se devolvió 1 moneda");
  await expect(page.getByRole("alert")).toContainText(
    "Revisa tu acceso en Ajustes",
  );
  expect(external).toContain(proxyUrl + "/api/generate");
});

test("Ajustes agrupa el servidor y los proveedores y permite practicar siempre en local", async ({
  page,
}) => {
  await page.getByLabel("Ajustes").click();
  const provider = page.getByLabel("Proveedor", { exact: true });
  const lab = page.getByText("Comparar modelos (Lab API)");
  await expect(provider).toBeHidden();
  await expect(lab).toBeHidden();
  await expect(page.getByLabel("URL del servidor de IA")).toBeHidden();
  await page.getByLabel(/Modo local/).check();
  await page.getByText("Opciones avanzadas").click();
  await expect(provider).toBeVisible();
  await expect(page.locator(".proxy")).toContainText(
    "recurre automáticamente a OpenAI si está configurado",
  );
  await expect(provider.locator("option:checked")).toHaveText(
    "fal.ai · Nano Banana 3 (principal)",
  );
  await provider.selectOption({ label: "OpenAI (respaldo opcional)" });
  await expect(provider).toHaveValue("1");
  await expect(page.getByLabel("Código de acceso beta")).toBeVisible();
  await expect(lab).toBeVisible();
  await page.getByLabel("Cerrar").click();
  await page.reload();
  await page.getByText("Animales").click();
  await expect(page.getByText(/Gratis · Tu foto/)).toBeVisible();
  await page.getByText(createLabel).click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await expect(page.getByText("0 monedas")).toBeVisible();
});

function wideImage() {
  const img = createCanvas(600, 300);
  const ctx = img.getContext("2d");
  const colors = ctx.createLinearGradient(0, 0, 600, 0);
  colors.addColorStop(0, "#ff0000");
  colors.addColorStop(1, "#0000ff");
  ctx.fillStyle = colors;
  ctx.fillRect(0, 0, 600, 300);
  return {
    name: "foto.png",
    mimeType: "image/png",
    buffer: img.toBuffer("image/png"),
  };
}

test("Animales permite encuadrar, volver a ajustar y comparar el mismo JPEG enviado", async ({
  page,
  browserName,
  isMobile,
}) => {
  await saveProxy(page, "codigo-beta");
  await page.getByText("Animales").click();
  await expect(page.getByRole("button", { name: "Cámara" })).toBeVisible();
  await expect(page.locator("input[capture]")).toHaveAttribute(
    "capture",
    "environment",
  );
  const file = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Galería" }).click();
  await (await file).setFiles(wideImage());
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveCSS("touch-action", "none");
  await checkFlow(page);
  const preview = () =>
    canvas.evaluate((el: HTMLCanvasElement) =>
      el.toDataURL("image/jpeg", 0.92),
    );
  const initial = await preview();
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const zoom = page.getByRole("slider", { name: "Zoom" });
  if (isMobile && browserName === "chromium") {
    await pinch(page, x, y, 35, 75);
    await expect
      .poll(async () => Number(await zoom.inputValue()))
      .toBeGreaterThan(1.9);
    await page.getByText("Centrar").click();
    expect((await preview()) === initial).toBe(true);
  }
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width / 4, y, { steps: 6 });
  await page.mouse.up();
  const panned = await preview();
  expect(panned !== initial).toBe(true);
  await zoom.press("End");
  const cropped = await preview();
  expect(cropped !== panned).toBe(true);
  await page.getByText("Continuar").click();
  const img = page.locator(".sample img");
  await expect
    .poll(() =>
      img.evaluate((el: HTMLImageElement) => [
        el.naturalWidth,
        el.naturalHeight,
      ]),
    )
    .toEqual([900, 900]);
  expect((await img.getAttribute("src")) === cropped).toBe(true);
  await page.getByText("Volver a encuadrar").click();
  expect((await preview()) === cropped).toBe(true);
  await page.getByText("Centrar").click();
  await expect(zoom).toHaveValue("1");
  expect((await preview()) === initial).toBe(true);
  await page.getByText("Cancelar").click();
  const sent = page.waitForRequest(
    (req) =>
      req.url() === proxyUrl + "/api/generate" && req.method() === "POST",
  );
  await buyAndGenerate(page);
  const body = (await sent).postDataJSON();
  expect(body.photo === cropped).toBe(true);
  expect(body.prompt).toContain("Tema: Animales");
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await checkFlow(page);
  for (const name of ["Barrido", "Foto original"]) {
    await page.getByRole("button", { name }).click();
    const reference = page.getByAltText("Foto original");
    expect((await reference.getAttribute("src")) === cropped).toBe(true);
    expect(await reference.boundingBox()).toEqual(
      await page.getByAltText("Dibujo del paso 1").boundingBox(),
    );
  }
  await page.getByLabel("Cambiar foto").click();
  await page.getByText("Volver a encuadrar").click();
  await page.getByText("Centrar").click();
  expect((await preview()) === initial).toBe(true);
});

test("Mis dibujos abre proyectos previos sin modificar sus imágenes", async ({
  page,
}) => {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("trazo-base", 1);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction("dibujos", "readwrite");
    const photo = document.createElement("canvas").toDataURL();
    ["digital", "paper", "hand", "botanical", "skull"].forEach((cat, i) =>
      tx.objectStore("dibujos").put({
        id: 1000 + i,
        cat,
        photo,
        source: "IA · Nano Banana 3",
        frames: Array(9).fill(photo),
      }),
    );
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  });
  await page.getByLabel("Mis dibujos").click();
  const gallery = page.getByRole("dialog");
  await expect(gallery.locator(".option")).toHaveCount(5);
  await expect(gallery.getByText("Rostros")).toHaveCount(2);
  for (const name of ["Partes del cuerpo", "Flores y plantas", "Objetos"])
    await expect(gallery.getByText(name)).toBeVisible();
  await checkFlow(page);
  await gallery.getByText("Rostros").last().click();
  await expect(page.getByText(/Dibuja un óvalo suave/)).toBeVisible();
  await page.getByRole("button", { name: "Foto original" }).click();
  await expect(page.getByAltText("Foto original")).toHaveAttribute(
    "src",
    /^data:image\/png/,
  );
  await checkFlow(page);
});

test("Cámara abre el mismo encuadre y permite cambiar de referencia", async ({
  page,
}) => {
  await page.getByText("Partes del cuerpo").click();
  const file = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Cámara" }).click();
  const chooser = await file;
  expect(await chooser.element().getAttribute("capture")).toBe("environment");
  await chooser.setFiles(wideImage());
  await expect(page.getByText("Encuadra tu foto")).toBeVisible();
  await page.getByText("Continuar").click();
  await expect(page.getByText("Tu foto está lista")).toBeVisible();
  await page.getByText("Elegir otra foto").click();
  await page.getByRole("button", { name: "Ilustración" }).click();
  await expect(page.locator(".sample img")).toHaveAttribute(
    "src",
    /hand-sketch\.webp$/,
  );
  await page.getByRole("button", { name: "Encuadrar", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Zoom" })).toHaveValue("1");
  await checkFlow(page);
});
