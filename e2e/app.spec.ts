import { pinch, touchGesture } from "./touch";
import { test, expect, type Page } from "@playwright/test";
import { createCanvas } from "@napi-rs/canvas";

const createLabel = "Crear mi dibujo paso a paso";
const localLabel = "Dibujar gratis sin conexión";

async function navigate(page: Page, name: "Inicio" | "Galería" | "Ajustes") {
  const button = page
    .getByRole("navigation")
    .getByRole("button", { name, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-current", "page");
}

async function aboveNavigation(page: Page, selector: string) {
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const last = await page.locator(selector).last().boundingBox();
  const bar = await page.getByRole("navigation").boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(bar!.y);
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function checkWidth(page: Page) {
  expect(
    await page.evaluate(
      () =>
        [
          document.documentElement,
          ...document.querySelectorAll("dialog[open]"),
        ].every((el) => el.scrollWidth <= el.clientWidth) &&
        document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

async function advanced(page: Page) {
  await page.getByLabel("Ajustes").click();
  await page.getByText("Opciones avanzadas").click();
}
async function checkFlow(page: Page) {
  await expect(page.locator("body")).not.toContainText(
    /\b(IA|modelo|proveedor|API|proxy|prompt|lab|gemini|openai|nano banana|fal\.ai)\b/i,
  );
  await checkWidth(page);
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
  const cards = page.locator(".tutorial");
  await expect(cards).toHaveCount(10);
  await checkFlow(page);
  await expect(page.locator(".tutorial .caption")).toHaveText([
    /^Rostros/,
    /^Partes del cuerpo/,
    /^Animales/,
    /^Paisajes/,
    /^Flores y plantas/,
    /^Objetos/,
    /^Anime/,
    /^Parejas/,
    /^Autos/,
    /^Frutas y verduras/,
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
  if (isMobile) await aboveNavigation(page, ".strip .template");
  await page.getByRole("button", { name: "Rostros", exact: true }).click();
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
  await navigate(page, "Galería");
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  await checkFlow(page);
  await page.locator(".saved-grid").getByText("Rostros").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
});
test("Tienda, cobro de la demo y devolución ante un fallo", async ({
  page,
}) => {
  await page.getByText("0 monedas").click();
  await expect(page.getByText("Modo pruebas")).toBeVisible();
  await expect(page.locator("dialog .option")).toHaveCount(4);
  await page.getByLabel("Cerrar").click();
  await page
    .getByRole("button", { name: "Partes del cuerpo", exact: true })
    .click();
  const create = page.getByText(createLabel);
  await create.click();
  await page.getByText("8 monedas", { exact: false }).first().click();
  await create.click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await expect(page.getByText("7 monedas")).toBeVisible();
  await page.getByLabel("Cambiar foto").click();
  await advanced(page);
  await page.getByText("Simular fallo", { exact: false }).click();
  await page.getByRole("button", { name: "Volver", exact: true }).click();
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
  await page.getByRole("checkbox", { name: "Local", exact: true }).uncheck();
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
  await expect(
    page.getByRole("button", { name: "Rostros", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(async () => (await fetch("./index.html")).text()),
  ).toContain('id="root"');
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Paisajes", exact: true }).click();
  await page.getByText(/Gratis · Tu foto/).waitFor();
  await page.getByText(createLabel).click();
  await expect(
    page.getByText("Marca la línea del horizonte con un trazo ligero."),
  ).toBeVisible();
});

test("Las diez láminas quedan en caché y comparten el paso 9 sin conexión", async ({
  page,
  context,
}) => {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => {
    const cache = await caches.open(
      (await caches.keys()).find((k) => k.startsWith("trazo-"))!,
    );
    return (await cache.keys())
      .filter((r) => r.url.includes("/art/sheet-"))
      .map((r) => r.url.split("/").pop())
      .sort();
  });
  expect(cached).toEqual([
    "sheet-animales.webp",
    "sheet-anime.webp",
    "sheet-autos.webp",
    "sheet-cuerpo.webp",
    "sheet-flores.webp",
    "sheet-frutas.webp",
    "sheet-objetos.webp",
    "sheet-paisajes.webp",
    "sheet-parejas.webp",
    "sheet-rostros.webp",
  ]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".step-badge")).toHaveText(
    Array(10).fill("Paso 9"),
  );
  const finished = await page.evaluateHandle(() =>
    Array.from(
      document.querySelectorAll<HTMLImageElement>(".tutorial .sketch"),
      (img) => img.src,
    ),
  );
  async function checkDrawings(selector: string) {
    const drawings = page.locator(selector);
    await expect(drawings).toHaveCount(10);
    await expect
      .poll(() =>
        drawings.evaluateAll(
          (images, sources) =>
            images.every((el, i) => {
              const img = el as HTMLImageElement;
              return img.naturalWidth > 300 && img.src === sources[i];
            }),
          finished,
        ),
      )
      .toBe(true);
  }
  await page.getByRole("button", { name: "Modo calco" }).click();
  await checkDrawings("dialog .sketch");
  await page.getByRole("button", { name: "Volver" }).click();
  await navigate(page, "Galería");
  await checkDrawings(".practice .sketch");
  await page.getByRole("button", { name: "Abrir Animales" }).click();
  await page.getByRole("slider", { name: "Paso", exact: true }).fill("9");
  expect(
    await page
      .getByAltText("Dibujo del paso 9")
      .evaluate(
        (img, sources) => img.getAttribute("src") === sources[2],
        finished,
      ),
  ).toBe(true);
  await page.getByRole("button", { name: "Barrido" }).click();
  await expect(page.getByAltText("Foto original")).toHaveAttribute(
    "src",
    /animal-photo\.webp$/,
  );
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
  await page.getByRole("button", { name: "Rostros", exact: true }).click();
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
  await page
    .getByRole("button", { name: "Partes del cuerpo", exact: true })
    .click();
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
  await page
    .getByRole("button", { name: "Partes del cuerpo", exact: true })
    .click();
  await page.getByText(localLabel).click();
  await page.getByRole("button", { name: "Barrido" }).click();
  const curtain = page.getByRole("slider", { name: "Barrido de comparación" });
  await expect(page.locator(".tag")).toHaveText(["Foto", "Dibujo"]);
  await expect(page.locator(".compare button")).toHaveCount(4);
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
  await page.getByRole("button", { name: "Rostros", exact: true }).click();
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
  await checkWidth(page);
});

// HTTP local: el WebKit de pruebas de este equipo no tiene TLS, y el proxy admite http en localhost.
const proxyUrl = "http://127.0.0.1:8787";
async function saveProxy(page: Page, code = "") {
  await advanced(page);
  await page.getByLabel("URL del servidor de IA").fill(proxyUrl + "/");
  if (code) await page.getByLabel("Código de acceso beta").fill(code);
  await page.getByRole("button", { name: "Guardar servidor" }).click();
  await expect(page.getByRole("status")).toContainText("Servidor guardado");
  await page.getByRole("button", { name: "Volver", exact: true }).click();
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
  await page.getByRole("button", { name: "Rostros", exact: true }).click();
  await expect(page.getByText(/Se enviará tu foto/)).toBeVisible();
  await buyAndGenerate(page);
  await page.getByText("Permitir y continuar").click();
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
  await page
    .getByRole("button", { name: "Partes del cuerpo", exact: true })
    .click();
  await expect(page.getByText(/Prueba en este dispositivo/)).toBeVisible();
  await advanced(page);
  await page
    .getByLabel("URL del servidor de IA")
    .fill("http://inseguro.example");
  await page.getByRole("button", { name: "Guardar servidor" }).click();
  await expect(page.getByRole("status")).toContainText("https://");
  await page.getByRole("button", { name: "Volver", exact: true }).click();
  await buyAndGenerate(page);
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await checkFlow(page);
  expect(external).toEqual([]);
  await page.getByLabel("Cambiar foto").click();
  await saveProxy(page, "codigo-incorrecto");
  await page.getByText(createLabel).click();
  await page.getByText("Permitir y continuar").click();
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
  await page.getByRole("button", { name: "Volver", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Animales", exact: true }).click();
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
  await page.getByRole("button", { name: "Animales", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cámara" })).toBeVisible();
  await expect(page.locator("input[capture]")).toHaveAttribute(
    "capture",
    "environment",
  );
  const file = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Subir foto" }).click();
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
  await page.getByText("Permitir y continuar").click();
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
  await navigate(page, "Galería");
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  const gallery = page.locator(".saved-grid");
  await expect(gallery.locator(".saved")).toHaveCount(5);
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
  await page
    .getByRole("button", { name: "Partes del cuerpo", exact: true })
    .click();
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

test("Inicio anima las diez referencias locales y respeta el movimiento reducido", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" || req.url().startsWith("https:"))
      requests.push(req.url());
  });
  await page.reload();
  const art = page.locator(".tutorial .art");
  await expect(art).toHaveCount(10);
  await expect(art.locator(".sketch")).toHaveCount(10);
  await expect
    .poll(() =>
      art.evaluateAll((cards) =>
        cards.every((card) => {
          const photo = card.querySelector<HTMLImageElement>(".reference")!;
          const step = card.querySelector(".step-badge")!;
          const frame = card.getBoundingClientRect();
          const thumb = photo.getBoundingClientRect();
          const badge = step.getBoundingClientRect();
          return (
            photo.naturalWidth > 800 &&
            (photo.src.endsWith("-photo.webp") ||
              photo.src.includes("/art/ref-")) &&
            thumb.left >= frame.left &&
            thumb.left - frame.left < 14 &&
            frame.bottom - thumb.bottom < 14 &&
            thumb.bottom <= frame.bottom &&
            parseFloat(getComputedStyle(photo).borderRadius) > 0 &&
            frame.right - badge.right < 14 &&
            badge.right <= frame.right &&
            frame.bottom - badge.bottom < 14 &&
            badge.bottom <= frame.bottom &&
            thumb.right < badge.left &&
            /^Paso [1-9]$/.test(step.textContent!)
          );
        }),
      ),
    )
    .toBe(true);
  const badges = art.locator(".step-badge");
  await expect
    .poll(async () => new Set(await badges.allTextContents()).size)
    .toBeGreaterThan(2);
  // Comprueba los cambios del dibujo y del número en cada tarjeta.
  await page.evaluate(() => {
    for (const card of document.querySelectorAll(".tutorial .art")) {
      const current = () => card.querySelector("img")!.src;
      const frame = current(),
        step = card.textContent;
      const observer = new MutationObserver(() => {
        if (card.textContent !== step && current() !== frame) {
          card.setAttribute("data-advanced", "");
          observer.disconnect();
        }
      });
      observer.observe(card, {
        attributes: true,
        characterData: true,
        childList: true,
        subtree: true,
      });
    }
  });
  await expect(page.locator("[data-advanced]")).toHaveCount(10);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(badges).toHaveText(Array(10).fill("Paso 9"));
  await page.waitForTimeout(2300);
  await expect(badges).toHaveText(Array(10).fill("Paso 9"));
  await expect(art.locator('img.sketch[src^="data:image/png"]')).toHaveCount(
    10,
  );
  await checkFlow(page);
  expect(requests).toEqual([]);
});

test("La barra inferior deja accesibles Inicio, Galería y Ajustes a 390 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const bar = page.getByRole("navigation");
  await expect(bar.getByRole("button")).toHaveText([
    "Inicio",
    "Galería",
    "Ajustes",
  ]);
  await expect(page.locator("header button")).toHaveCount(2);
  const box = (await bar.boundingBox())!;
  expect(box.y + box.height).toBe(844);
  async function visibleWithoutScrolling(selector: string) {
    await checkFlow(page);
    const last = (await page.locator(selector).last().boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(box.y);
  }
  await visibleWithoutScrolling(".card");
  await page.getByRole("button", { name: "Rostros", exact: true }).click();
  await visibleWithoutScrolling(".tools .secondary");
  await page.getByRole("button", { name: "Encuadrar", exact: true }).click();
  await expect(page.locator("canvas")).toBeVisible();
  await visibleWithoutScrolling(".tools .secondary");
  await page.getByText("Cancelar").click();
  await page.getByText(localLabel).click();
  await page.getByRole("button", { name: "Barrido" }).click();
  await visibleWithoutScrolling(".align-photo");
  await navigate(page, "Galería");
  await checkFlow(page);
  await aboveNavigation(page, ".practice-actions button");
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  await page.getByRole("button", { name: /Eliminar Rostros/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Eliminar", exact: true })
    .click();
  await checkFlow(page);
  await page.getByRole("button", { name: "Ir a Inicio" }).click();
  await expect(
    page.getByRole("heading", { name: "Tutoriales paso a paso" }),
  ).toBeVisible();
  await navigate(page, "Ajustes");
  await checkWidth(page);
  await page.getByText("Opciones avanzadas").click();
  await checkWidth(page);
  await aboveNavigation(page, ".advanced label");
  await page.getByText("Comparar modelos (Lab API)").click();
  await checkWidth(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cerrar" })
    .click();
  await navigate(page, "Inicio");
  await checkFlow(page);
  await page.getByText("0 monedas").click();
  await checkWidth(page);
});

async function drawOnScreen(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Modo calco" });
  await expect(
    dialog.getByRole("heading", { name: "¿Cómo vas a calcar?" }),
  ).toBeVisible();
  await checkWidth(page);
  await dialog.getByRole("button", { name: /Dibujar en pantalla/ }).click();
}

test("Para practicar permite calcar o seguir los nueve pasos sin subir fotos ni gastar monedas", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") calls.push(req.url());
  });
  await navigate(page, "Galería");
  await expect(
    page.getByRole("button", { name: "Para practicar" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("article")).toHaveCount(10);
  const card = page.getByRole("article", { name: "Flores y plantas" });
  const finished = await card.locator(".sketch").getAttribute("src");
  expect(finished).toMatch(/^data:image\/png/);
  await card.getByRole("button", { name: "Calcar" }).click();
  await drawOnScreen(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByAltText("Plantilla para calcar")).toHaveAttribute(
    "src",
    finished!,
  );
  await dialog.getByText("Volver").click();
  await card.getByRole("button", { name: "Paso a paso" }).click();
  const slider = page.getByRole("slider", { name: "Paso", exact: true });
  await expect(slider).toHaveValue("1");
  await slider.fill("5");
  await page.getByRole("button", { name: "Barrido" }).click();
  await page.getByRole("button", { name: "Ajustar foto" }).click();
  await page.getByRole("slider", { name: "Zoom" }).fill("120");
  await page.getByRole("button", { name: "Listo" }).click();
  const src = await page.getByAltText("Dibujo del paso 5").getAttribute("src");
  await page.getByRole("button", { name: "Calcar" }).click();
  await drawOnScreen(page);
  await expect(dialog.getByAltText("Plantilla para calcar")).toHaveAttribute(
    "src",
    src!,
  );
  await dialog.getByText("Volver").click();
  await expect(slider).toHaveValue("5");
  await expect(page.getByRole("button", { name: "Barrido" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect((await alignments(page))[0].zoom).toBeCloseTo(1.2);
  await page.getByRole("button", { name: "Foto original" }).click();
  await expect(page.getByAltText("Foto original")).toHaveAttribute(
    "src",
    /botanical-photo.webp$/,
  );
  await page.getByRole("button", { name: "Vista vertical" }).click();
  await expect(page.locator("figure")).toHaveCount(9);
  expect(
    await page
      .locator("figure .sheet > img")
      .evaluateAll(
        (drawings) =>
          new Set(drawings.map((img) => img.getAttribute("src"))).size,
      ),
  ).toBe(9);
  await page
    .locator("figure")
    .last()
    .getByRole("button", { name: "Calcar" })
    .click();
  await drawOnScreen(page);
  await expect(dialog.getByAltText("Plantilla para calcar")).toHaveAttribute(
    "src",
    finished!,
  );
  await dialog.getByText("Volver").click();
  await expect(page.locator("figure")).toHaveCount(9);
  await checkFlow(page);
  await navigate(page, "Galería");
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  await expect(page.getByText("Tu primer dibujo te espera")).toBeVisible();
  await expect(page.getByText("0 monedas")).toBeVisible();
  expect(calls).toEqual([]);
});

test("Mis dibujos muestra dos columnas y permite cancelar o confirmar el borrado", async ({
  page,
}) => {
  for (const name of ["Animales", "Objetos"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.getByText(localLabel).click();
    await expect(page.getByText("Paso 1 de 9")).toBeVisible();
    await navigate(page, "Inicio");
  }
  await navigate(page, "Galería");
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  const cards = page.locator(".saved");
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("Objetos");
  const boxes = await cards.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().toJSON()),
  );
  expect(boxes[0].y).toBe(boxes[1].y);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].right);
  await expect(cards.locator("small").first()).toHaveText(/\d+ .+ \d{4}/);
  await expect(cards.locator("img")).toHaveCount(2);
  await checkFlow(page);
  const remove = page.getByRole("button", { name: /Eliminar Objetos/ });
  await remove.click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(cards).toHaveCount(2);
  await remove.click();
  await checkWidth(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Eliminar", exact: true })
    .click();
  await expect(cards).toHaveCount(1);
  await page.reload();
  await navigate(page, "Galería");
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  await expect(cards).toHaveCount(1);
  await cards.getByRole("button", { name: /Abrir Animales/ }).click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await page.getByLabel("Siguiente").click();
  const src = await page.getByAltText("Dibujo del paso 2").getAttribute("src");
  await page.getByRole("button", { name: "Calcar" }).click();
  await drawOnScreen(page);
  await expect(page.getByAltText("Plantilla para calcar")).toHaveAttribute(
    "src",
    src!,
  );
  await page.getByRole("button", { name: "Volver", exact: true }).click();
  await expect(page.getByText("Paso 2 de 9")).toBeVisible();
});

test("Modo calco desde Inicio permite mover, graduar, bloquear y volver sin coste", async ({
  page,
  isMobile,
  browserName,
}) => {
  const calls: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") calls.push(req.url());
  });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: async (kind: string) => {
          document.body.dataset.wake = kind;
          return {
            release: async () => {
              document.body.dataset.wake = "released";
            },
          };
        },
      },
    });
    // El calco ampliado también debe funcionar sin la API nativa.
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      value: undefined,
    });
  });
  await page.getByRole("button", { name: "Modo calco" }).click();
  const dialog = page.getByRole("dialog", { name: "Modo calco" });
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(dialog.getByText("Plantillas para calcar")).toBeVisible();
  await expect(dialog.locator(".template")).toHaveCount(10);
  await checkWidth(page);
  await button("Fotos").click();
  await expect(dialog.locator("img.template-photo")).toHaveCount(10);
  await button("Dibujos").click();
  const cat = await button("Calcar Animales")
    .locator(".sketch")
    .getAttribute("src");
  expect(cat).toMatch(/^data:image\/png/);
  await button("Calcar Animales").click();
  await drawOnScreen(page);
  await expect(button("Calco en pantalla")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("body")).toHaveAttribute("data-wake", "screen");
  await expect(
    dialog.getByText("Sube el brillo de tu pantalla y coloca el papel encima"),
  ).toBeVisible();
  const image = dialog.getByAltText("Plantilla para calcar");
  const stage = dialog.locator(".trace-stage");
  const scale = dialog.getByRole("slider", { name: "Escala" });
  await expect(image).toHaveAttribute("src", cat!);
  const rect = (await stage.boundingBox())!;
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  if (isMobile && browserName === "chromium") {
    await pinch(page, x, y, 40, 60);
    await expect(scale).toHaveValue("150");
    await touchGesture(page, [{ x, y }], [{ x: x + 21, y: y + 4 }]);
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 21, y + 4);
    await page.mouse.up();
  }
  const transform = () =>
    image.evaluate((el) => (el as HTMLElement).style.transform);
  await expect.poll(transform).not.toContain("translate(0%, 0%)");
  await scale.press("Home");
  await expect(scale).toHaveValue("50");
  await scale.press("End");
  await expect(scale).toHaveValue("200");
  const opacity = dialog.getByRole("slider", { name: "Opacidad" });
  await opacity.press("Home");
  await expect(opacity).toHaveValue("10");
  await opacity.fill("62");
  await expect(image).toHaveCSS("opacity", "0.62");
  await dialog.getByRole("slider", { name: "Girar" }).fill("-90");
  await button("Voltear").click();
  await button("Cuadrícula").click();
  await expect(dialog.locator(".trace-grid")).toBeVisible();
  await expect(button("Voltear")).toHaveAttribute("aria-pressed", "true");
  expect(await transform()).toContain("rotate(-90deg)");
  expect(await transform()).toContain("scaleX(-1)");
  await checkWidth(page);
  const before = await image.boundingBox();
  await button("Bloquear pantalla").click();
  await expect(dialog.getByRole("slider")).toHaveCount(0);
  await expect(button("Desbloquear")).toBeVisible();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 55, y + 20);
  await page.mouse.up();
  expect(await image.boundingBox()).toEqual(before);
  await checkWidth(page);
  await button("Desbloquear").click();
  await expect(button("Desbloquear")).toBeVisible();
  await button("Desbloquear").press("Enter");
  await button("Restablecer").click();
  await expect(scale).toHaveValue("100");
  await button("Pantalla completa").click();
  await expect(stage).toHaveCSS("height", page.viewportSize()!.height + "px");
  await button("Salir de pantalla completa").click();
  await button("Volver").click();
  await expect(dialog.getByText("Plantillas para calcar")).toBeVisible();
  await button("Volver").click();
  await expect(page.locator("body")).toHaveAttribute("data-wake", "released");
  await expect(page.getByText("0 monedas")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Tutoriales paso a paso" }),
  ).toBeVisible();
  expect(calls).toEqual([]);
});

test("Modo calco acepta una foto propia y ofrece Calco en pantalla si se deniega la cámara", async ({
  page,
}) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          throw new DOMException("Sin permiso", "NotAllowedError");
        },
      },
      configurable: true,
    });
  });
  await page.getByRole("button", { name: "Modo calco" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Calca una foto/ }).click();
  await checkWidth(page);
  await expect(dialog.locator("input[capture]")).toHaveAttribute(
    "capture",
    "environment",
  );
  const file = page.waitForEvent("filechooser");
  await dialog.getByText("Subir una foto").click();
  await (await file).setFiles(wideImage());
  await drawOnScreen(page);
  const image = dialog.getByAltText("Plantilla para calcar");
  await expect(image).toHaveAttribute("src", /^blob:/);
  await expect
    .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBe(600);
  await dialog.getByText("Proyector con cámara").click();
  await expect(dialog.getByRole("alert")).toContainText(
    "No se pudo abrir la cámara",
  );
  await expect(dialog.getByRole("alert")).toContainText("Safari para iPhone");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Ocupada", "NotReadableError");
    };
  });
  await dialog.getByRole("button", { name: "Reintentar" }).click();
  await expect(dialog.getByRole("alert")).toContainText("en uso");
  await checkFlow(page);
  await dialog.getByRole("button", { name: "Usar Calco en pantalla" }).click();
  await expect(image).toHaveAttribute("src", /^blob:/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined });
  });
  await dialog.getByText("Proyector con cámara").click();
  await expect(dialog.getByRole("alert")).toContainText(
    "No se pudo abrir la cámara",
  );
  await dialog.getByRole("button", { name: "Usar Calco en pantalla" }).click();
  await dialog.getByText("Cambiar").click();
  const objects = dialog.getByRole("button", { name: "Calcar Objetos" });
  const skull = await objects.locator(".sketch").getAttribute("src");
  expect(skull).toMatch(/^data:image\/png/);
  await objects.click();
  await drawOnScreen(page);
  await expect(image).toHaveAttribute("src", skull!);
  await dialog.getByText("Volver").click();
  await expect(dialog.getByText("Plantillas para calcar")).toBeVisible();
  await dialog.getByText("Volver").click();
  await expect(page.getByText("0 monedas")).toBeVisible();
});

test("Proyector solicita la cámara trasera y detiene todas las pistas al cambiar, salir o recibir permisos tarde", async ({
  page,
}) => {
  await page.evaluate(() => {
    const data = document.body.dataset;
    data.stopped = "0";
    // Simula también las pistas adicionales de la cámara y el permiso pendiente.
    let requests = 0;
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        async getUserMedia(options: MediaStreamConstraints) {
          data.options = JSON.stringify(options);
          requests++;
          if (requests === 3)
            await new Promise<void>((resolve) => {
              document.addEventListener("permitir", () => resolve(), {
                once: true,
              });
            });
          const tracks = [1, 2].map(() =>
            Object.assign(new EventTarget(), {
              stop() {
                data.stopped = String(Number(data.stopped) + 1);
              },
            }),
          );
          return { getTracks: () => tracks };
        },
      },
    });
    Object.defineProperty(HTMLMediaElement.prototype, "srcObject", {
      writable: true,
      value: null,
    });
    HTMLMediaElement.prototype.play = async function () {
      if (this.srcObject) data.playing = String(requests);
    };
  });
  await page.getByRole("button", { name: "Modo calco" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Calcar Rostros" }).click();
  await drawOnScreen(page);
  const camera = dialog.getByRole("button", { name: "Proyector con cámara" });
  const screen = dialog.getByRole("button", {
    name: "Calco en pantalla",
    exact: true,
  });
  const body = page.locator("body");
  await camera.click();
  await expect(body).toHaveAttribute(
    "data-options",
    JSON.stringify({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    }),
  );
  await expect(body).toHaveAttribute("data-playing", "1");
  await expect(
    dialog.getByText(
      "Apoya el teléfono sobre un vaso, libros o trípode para calcar sobre el papel",
    ),
  ).toBeVisible();
  await expect(dialog.getByRole("slider")).toHaveCount(3);
  const zoom = dialog.getByRole("group", { name: "Zoom de cámara" });
  await expect(zoom.getByText("1x")).toHaveAttribute("aria-pressed", "true");
  await zoom.getByText("2x").click();
  await expect(zoom.getByText("2x")).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.locator("video")).toHaveCSS(
    "transform",
    "matrix(2, 0, 0, 2, 0, 0)",
  );
  await dialog.getByRole("button", { name: "Voltear" }).click();
  await dialog.getByRole("button", { name: "Bloquear pantalla" }).click();
  await checkWidth(page);
  await dialog.getByRole("button", { name: "Desbloquear" }).press("Space");
  await screen.click();
  await expect(body).toHaveAttribute("data-stopped", "2");
  await camera.click();
  await expect(body).toHaveAttribute("data-playing", "2");
  await dialog.getByText("Volver").click();
  await expect(body).toHaveAttribute("data-stopped", "4");
  await dialog.getByText("Volver").click();
  await page.getByRole("button", { name: "Modo calco" }).click();
  await dialog.getByRole("button", { name: "Calcar Rostros" }).click();
  await drawOnScreen(page);
  await camera.click();
  await screen.click();
  await page.evaluate(() => document.dispatchEvent(new Event("permitir")));
  await expect(body).toHaveAttribute("data-stopped", "6");
});

test("Ver todo muestra dos columnas de tutoriales animados y permite practicar el ejemplo gratis", async ({
  page,
}) => {
  const section = page.getByRole("region", { name: "Tutoriales paso a paso" });
  await expect(section.locator(".tutorial")).toHaveCount(10);
  expect(
    await section
      .locator(".strip")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBe(true);
  await section.getByRole("button", { name: "Ver todo" }).click();
  const sheet = page.getByRole("dialog", { name: "Tutoriales paso a paso" });
  const cards = sheet.locator(".tutorial");
  await expect(cards).toHaveCount(10);
  await expect(sheet.getByText("9 pasos", { exact: true })).toHaveCount(10);
  await expect(cards.locator(".step-badge")).toHaveCount(10);
  await checkWidth(page);
  const columns = await cards.evaluateAll(
    (items) =>
      new Set(items.map((card) => card.getBoundingClientRect().left)).size,
  );
  expect(columns).toBe(2);
  const firstFrame = await cards.last().locator(".sketch").getAttribute("src");
  await expect
    .poll(
      async () =>
        (await cards.last().locator(".sketch").getAttribute("src")) !==
        firstFrame,
    )
    .toBe(true);
  await sheet.getByRole("button", { name: "Frutas y verduras" }).click();
  await expect(page.locator(".sample img")).toHaveAttribute(
    "src",
    /ref-frutas\.webp$/,
  );
  await checkWidth(page);
  await page.getByRole("button", { name: "Ilustración" }).click();
  const sample = await page.locator(".sample img").getAttribute("src");
  await page
    .getByRole("button", { name: /Practicar el ejemplo gratis/ })
    .click();
  await page.getByRole("button", { name: "Vista vertical" }).click();
  await expect(page.locator("figure")).toHaveCount(9);
  await expect(page.getByAltText("Dibujo del paso 9")).toHaveAttribute(
    "src",
    sample!,
  );
  await expect(page.getByText("0 monedas")).toBeVisible();
  await checkWidth(page);
});

test("El Estudio comparte favoritos con Inicio, filtra los diez temas y se abre desde Galería", async ({
  page,
}) => {
  const section = page.getByRole("region", { name: "Plantillas para calcar" });
  const dialog = page.getByRole("dialog");
  await expect(section.locator(".template")).toHaveCount(10);
  await section.getByRole("button", { name: "Ver todo" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Estudio de calco" }),
  ).toBeVisible();
  const filters = dialog.getByRole("group", { name: "Filtrar plantillas" });
  const cards = dialog.locator(".template");
  await expect(filters.getByRole("button")).toHaveCount(12);
  await filters.getByRole("button", { name: "Favoritos" }).click();
  await expect(dialog.getByText("Aún no tienes favoritos")).toBeVisible();
  await checkWidth(page);
  await dialog.getByRole("button", { name: "Ver plantillas" }).click();
  await expect(cards).toHaveCount(10);
  for (const name of [
    "Rostros",
    "Animales",
    "Anime",
    "Parejas",
    "Autos",
    "Frutas y verduras",
    "Paisajes",
    "Flores",
    "Cuerpo",
    "Objetos",
  ]) {
    const chip = filters.getByRole("button", { name, exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText(
      name === "Cuerpo" ? "Partes del cuerpo" : name,
    );
    await checkWidth(page);
  }
  await cards.getByRole("button", { name: "Favorito · Objetos" }).click();
  await dialog.getByRole("button", { name: "Volver" }).click();
  await expect(
    section.getByRole("button", { name: "Favorito · Objetos" }),
  ).toHaveAttribute("aria-pressed", "true");
  await section.getByRole("button", { name: "Favorito · Anime" }).click();
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("trazo.favoritos")!),
    ),
  ).toEqual(["skull", "anime"]);
  await page.reload();
  await navigate(page, "Galería");
  await page.getByRole("button", { name: "Estudio de calco" }).click();
  await filters.getByRole("button", { name: "Favoritos" }).click();
  await expect(cards).toHaveCount(2);
  await dialog.getByRole("button", { name: "Favorito · Objetos" }).click();
  await expect(cards).toHaveCount(1);
  await dialog.getByRole("button", { name: "Calcar Anime" }).click();
  await drawOnScreen(page);
  await checkWidth(page);
  await dialog.getByRole("button", { name: "Volver" }).click();
  await expect(dialog.getByText("Plantillas para calcar")).toBeVisible();
  await dialog.getByRole("button", { name: "Volver" }).click();
  await expect(page.getByRole("heading", { name: "Galería" })).toBeVisible();
  await navigate(page, "Inicio");
  await section.getByRole("button", { name: "Calcar Anime" }).click();
  await drawOnScreen(page);
  await checkWidth(page);
});

test("Calca una foto abre la cámara de captura y deja elegir el proyector sin enviar la foto", async ({
  page,
}) => {
  const posts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") posts.push(req.url());
  });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          document.body.dataset.camera = "requested";
          throw Error("Cámara de prueba");
        },
      },
    });
  });
  await page.getByRole("button", { name: "Modo calco" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Calca una foto/ }).click();
  const file = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "Cámara", exact: true }).click();
  const chooser = await file;
  expect(await chooser.element().getAttribute("capture")).toBe("environment");
  await chooser.setFiles(wideImage());
  await expect(dialog.getByText("¿Cómo vas a calcar?")).toBeVisible();
  await checkWidth(page);
  expect(await page.locator("body").getAttribute("data-camera")).toBeNull();
  await dialog.getByRole("button", { name: /Dibujar con cámara/ }).click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-camera",
    "requested",
  );
  await expect(dialog.getByRole("alert")).toBeVisible();
  await checkWidth(page);
  await dialog.getByText("Usar Calco en pantalla").click();
  await expect(dialog.getByAltText("Plantilla para calcar")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  expect(posts).toEqual([]);
});

test("Generación con IA aplica los seis estilos al servidor y recupera el último desde Mis dibujos", async ({
  page,
}) => {
  await saveProxy(page, "codigo-beta");
  const calls: { prompt: string; provider: string }[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url() === proxyUrl + "/api/generate")
      calls.push(req.postDataJSON());
  });
  await page.getByText("0 monedas").click();
  await page.getByText("8 monedas", { exact: false }).first().click();
  await page.getByRole("button", { name: "Modo calco" }).click();
  await page
    .getByRole("group", { name: "Filtrar plantillas" })
    .getByText("Autos")
    .click();
  await page.getByRole("button", { name: /Generación con IA/ }).click();
  await expect(page.locator(".sample img")).toHaveAttribute(
    "src",
    /ref-autos\.webp$/,
  );
  const category = page.getByRole("combobox", { name: "Tema del dibujo" });
  await category.selectOption({ label: "Parejas" });
  await expect(page.locator(".sample img")).toHaveAttribute(
    "src",
    /ref-parejas\.webp$/,
  );
  const styles = [
    "Lápiz limpio",
    "Carbón marcado",
    "Tinta anime",
    "Línea arquitectónica",
    "Boceto suave",
    "Acuarela",
  ];
  const picker = page.getByRole("button", { name: /Estilo de dibujo/ });
  await expect(picker).toContainText("Lápiz limpio");
  for (const [i, style] of styles.entries()) {
    await picker.click();
    const modal = page.getByRole("dialog", { name: "Elige un estilo" });
    await expect(modal.locator("button[aria-pressed]")).toHaveCount(6);
    await expect(modal.locator("button[aria-pressed=true]")).toHaveCount(1);
    await checkWidth(page);
    await modal.getByRole("button", { name: style, exact: true }).click();
    await expect(picker).toContainText(style);
    await checkWidth(page);
    await page.getByText(createLabel).click();
    if (i === 0) await page.getByText("Permitir y continuar").click();
    await expect(page.getByText("Paso 1 de 9")).toBeVisible();
    expect(calls).toHaveLength(i + 1);
    expect(calls[i].prompt).toContain(style);
    expect(calls[i].prompt).toContain("Tema: Parejas");
    expect(calls[i].provider).toBe("fal");
    if (i < styles.length - 1) await page.getByLabel("Cambiar foto").click();
  }
  await page.reload();
  await navigate(page, "Galería");
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  await expect(page.locator(".saved").first()).toContainText("Acuarela");
  await page
    .locator(".saved")
    .first()
    .getByRole("button", { name: /Abrir/ })
    .click();
  await page.getByLabel("Cambiar foto").click();
  await expect(picker).toContainText("Acuarela");
  await checkWidth(page);
});

test("El consentimiento protege el envío y el saldo, se recuerda y se puede retirar o conceder en Privacidad", async ({
  page,
}) => {
  await saveProxy(page, "codigo-beta");
  const calls: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") calls.push(req.postDataJSON().provider);
  });
  await advanced(page);
  await page.getByLabel("Proveedor", { exact: true }).selectOption("1");
  await page.getByRole("button", { name: "Volver", exact: true }).click();
  await page.getByRole("button", { name: "Anime", exact: true }).click();
  await page.locator('input[type="file"]').first().setInputFiles(wideImage());
  await page.getByText("Continuar").click();
  await buyAndGenerate(page);
  const dialog = page.getByRole("dialog", { name: "Tu foto y la IA" });
  await expect(dialog).toContainText(/fal.ai u OpenAI/);
  await expect(dialog).toContainText("9 pasos");
  await checkWidth(page);
  await dialog.getByText("Ahora no").click();
  await expect(dialog).toHaveCount(0);
  expect(calls).toEqual([]);
  await expect(page.getByText("8 monedas", { exact: true })).toBeVisible();
  const create = page.getByText(createLabel);
  await create.click();
  await dialog.getByText("Permitir y continuar").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  expect(calls).toEqual(["openai"]);
  await expect(page.getByText("7 monedas")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Anime", exact: true }).click();
  await create.click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  expect(calls).toEqual(["openai", "fal"]);
  await navigate(page, "Ajustes");
  const permission = page.getByRole("switch", {
    name: "Procesamiento de fotos con IA",
  });
  await expect(permission).toBeChecked();
  await permission.click();
  await expect(page.getByRole("dialog")).toContainText("se conservarán");
  await checkWidth(page);
  await page.getByText("Cancelar").click();
  await expect(permission).toBeChecked();
  await permission.click();
  await page.getByRole("button", { name: "Retirar permiso" }).click();
  await expect(permission).not.toBeChecked();
  await page.reload();
  await navigate(page, "Galería");
  await page.getByText("Mis dibujos").click();
  await expect(page.locator(".saved")).toHaveCount(2);
  await navigate(page, "Inicio");
  await page.getByRole("button", { name: "Anime", exact: true }).click();
  await create.click();
  await dialog.getByText("Ahora no").click();
  expect(calls).toHaveLength(2);
  await navigate(page, "Ajustes");
  await permission.click();
  await dialog.getByText("Permitir y continuar").click();
  await expect(permission).toBeChecked();
  expect(calls).toHaveLength(2);
});

test("El laboratorio también espera permiso antes de comparar con un proveedor externo", async ({
  page,
}) => {
  await saveProxy(page, "codigo-beta");
  await advanced(page);
  await page.getByText("Comparar modelos (Lab API)").click();
  const run = page.getByRole("button", {
    name: "Comparar modelos",
    exact: true,
  });
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") requests.push(req.url());
  });
  await run.click();
  await page.getByText("Ahora no").click();
  expect(requests).toEqual([]);
  await run.click();
  await checkWidth(page);
  await page.getByText("Permitir y continuar").click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  expect(requests).toEqual([proxyUrl + "/api/generate"]);
  await checkWidth(page);
});
