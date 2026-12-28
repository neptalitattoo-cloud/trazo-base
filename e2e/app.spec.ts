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

test("Barrido y Foto original comparan el paso con la foto", async ({
  page,
  isMobile,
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
    const cdp = await page.context().newCDPSession(page);
    const fingers = (d: number) => [
      { x: x - d, y, id: 1 },
      { x: x + d, y, id: 2 },
    ];
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: fingers(35),
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(75),
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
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
