import { createCanvas, loadImage } from "@napi-rs/canvas";
import { pinch } from "./touch";
import { test, expect, type Page } from "@playwright/test";

const dialog = (page: Page) => page.getByRole("dialog", { name: "Modo calco" });
const button = (page: Page, name: string) =>
  dialog(page).getByRole("button", { name, exact: true });
const slider = (page: Page, name: string) =>
  dialog(page).getByRole("slider", { name, exact: true });
const stage = (page: Page) => dialog(page).locator(".trace-stage");
const image = (page: Page) =>
  dialog(page).getByAltText("Plantilla para calcar");
const plane = (page: Page) => dialog(page).locator(".trace-plane");

async function width(page: Page) {
  expect(
    await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("dialog[open],.trace-tools,.trace-top"),
      ].every(
        (el) =>
          el.scrollWidth <= el.clientWidth && el.scrollWidth <= innerWidth,
      ),
    ),
  ).toBe(true);
}
async function fromStepFour(page: Page) {
  await page.getByRole("button", { name: "Galería", exact: true }).click();
  await page.getByRole("button", { name: "Abrir Animales" }).click();
  await page.getByRole("slider", { name: "Paso", exact: true }).fill("4");
  const src = await page.getByAltText("Dibujo del paso 4").getAttribute("src");
  await page.getByRole("button", { name: "Calcar", exact: true }).click();
  await expect(
    dialog(page).getByAltText("Imagen elegida para calcar"),
  ).toHaveAttribute("src", src!);
}
async function move(page: Page, dx: number, dy: number) {
  const box = (await stage(page).boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}
async function align(page: Page) {
  await slider(page, "Escala").fill("125");
  await slider(page, "Girar").fill("17");
  await slider(page, "Opacidad").fill("61");
  await button(page, "Voltear").click();
  await move(page, 15, -9);
  await expect(image(page)).toHaveCSS("opacity", "0.61");
  const style = await image(page).getAttribute("style");
  expect(style).toContain("rotate(17deg)");
  expect(style).toContain("scaleX(-1)");
  expect(style).not.toContain("translate(0%, 0%)");
}
async function navigateSteps(page: Page) {
  const steps = dialog(page).getByRole("group", { name: "Pasos del calco" });
  const before = await image(page).getAttribute("style");
  const matrix = await plane(page).getAttribute("style");
  const sources = new Set<string>();
  for (const n of [3, 4, 1, 9, 2, 5, 6, 7, 8]) {
    const target =
      n === 3
        ? "Paso anterior"
        : n === 4
          ? "Paso siguiente"
          : "Ir al paso " + n;
    await button(page, target).click();
    await expect(steps).toContainText("Paso " + n + " / 9");
    await expect(image(page)).toHaveAttribute("style", before!);
    expect(await plane(page).getAttribute("style")).toBe(matrix);
    sources.add((await image(page).getAttribute("src"))!);
  }
  expect(sources.size).toBe(9);
  await width(page);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("trazo-base.proxy", "http://127.0.0.1:8787");
    localStorage.setItem("trazo.saldo", "2");
    localStorage.setItem("trazo-base.acceso", "codigo-beta");
  });
  await page.goto("./");
});

test("Al calcar el paso 4 en pantalla, los nueve pasos comparten el encuadre", async ({
  page,
}) => {
  await fromStepFour(page);
  await button(page, "Dibujar en pantalla").click();
  await expect(dialog(page).getByText("Paso 4 / 9")).toBeVisible();
  await align(page);
  await navigateSteps(page);
  await button(page, "Pantalla completa").click();
  await button(page, "Paso siguiente").click();
  await expect(button(page, "Paso siguiente")).toBeDisabled();
  await expect(dialog(page).getByText("Paso 9 / 9")).toBeVisible();
  await width(page);
  await button(page, "Salir de pantalla completa").click();
  await button(page, "Volver").click();
  await expect(
    page.getByRole("slider", { name: "Paso", exact: true }),
  ).toHaveValue("4");
});

test("Una lámina generada a partir de una foto conserva los recortes del servidor", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Rostros", exact: true }).click();
  const file = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Subir foto" }).click();
  await (await file).setFiles("public/art/animal-photo.webp");
  await page.getByText("Continuar", { exact: true }).click();
  await page.getByText("Crear mi dibujo paso a paso").click();
  await page.getByText("Permitir y continuar").click();
  await page.getByRole("slider", { name: "Paso", exact: true }).fill("4");
  const src = await page.getByAltText("Dibujo del paso 4").getAttribute("src");
  await page.getByRole("button", { name: "Calcar", exact: true }).click();
  await button(page, "Dibujar en pantalla").click();
  await expect(image(page)).toHaveAttribute("src", src!);
  await navigateSteps(page);
});

test("Estudio distingue las nueve capas de una plantilla y una foto suelta", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Modo calco" }).click();
  await button(page, "Calcar Animales").click();
  await button(page, "Dibujar en pantalla").click();
  await expect(dialog(page).getByText("Paso 9 / 9")).toBeVisible();
  await button(page, "Ir al paso 1").click();
  await expect(button(page, "Paso anterior")).toBeDisabled();
  await button(page, "Cambiar").click();
  await button(page, "Calca una foto").click();
  const file = page.waitForEvent("filechooser");
  await button(page, "Subir una foto").click();
  await (await file).setFiles("public/art/animal-photo.webp");
  await button(page, "Dibujar en pantalla").click();
  await expect(image(page)).toHaveAttribute("src", /^blob:/);
  await expect(
    dialog(page).getByRole("group", { name: "Pasos del calco" }),
  ).toHaveCount(0);
  await width(page);
});

type Scene = "paper" | "marks" | "blank" | "covered" | "ink" | "plain" | "desk";
async function syntheticCamera(page: Page) {
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 360;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    function draw() {
      const scene = document.body.dataset.scene ?? "paper";
      const dx = Number(document.body.dataset.dx ?? 0);
      const h = canvas.height;
      c.resetTransform();
      if (document.body.dataset.rotated === "true") {
        c.translate(canvas.width, h);
        c.rotate(Math.PI);
      }
      c.fillStyle = scene === "marks" ? "#efeee6" : "#30478c";
      c.fillRect(0, 0, 400, h);
      const w = h * 0.39;
      const corners = [
        [200 - w + dx, h * 0.15],
        [200 + w * 0.84 + dx, h * 0.1],
        [200 + w + dx, h * 0.82],
        [200 - w * 0.8 + dx, h * 0.9],
      ];
      if (scene === "desk") {
        // Detalles dispersos del borde superior que se desplazan con la cámara.
        let seed = 7543;
        const random = () =>
          (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        for (let i = 0; i < 120; i++) {
          c.fillStyle = i % 2 ? "#efe1b1" : "#101627";
          c.fillRect(
            Math.floor(12 + random() * 352) + dx,
            Math.floor(10 + random() * 102),
            4 + random() * 16,
            5 + random() * 12,
          );
        }
        return;
      }
      if (scene === "plain") {
        c.fillStyle = "#ffffff";
        c.fillRect(64 + dx, 90, 272, 180);
        return;
      }
      if (scene === "ink") {
        c.fillStyle = "#151515";
        c.fillRect(160, 168, 80, 24);
        return;
      }
      if (scene !== "blank") {
        // Detalles asimétricos de la mesa, fuera de la zona dibujable.
        c.fillStyle = scene === "marks" ? "#96947c" : "#d6a245";
        for (let i = 0; i < 8; i++) {
          c.fillRect(42 + i * 27 + dx, 14 + (i % 3) * 3, 8 + i, 4);
          c.fillRect(42 + i * 27 + dx, 14 + (i % 3) * 3, 4, 10);
        }
      }
      if (scene === "paper" || scene === "covered") {
        c.fillStyle = "#f8f6f1";
        c.beginPath();
        for (const [x, y] of corners) c.lineTo(x, y);
        c.closePath();
        c.fill();
        if (scene === "covered") {
          c.fillStyle = "#422c21";
          c.fillRect(0, 0, 200 - w * 0.32, h * 0.44);
        }
      } else if (scene === "marks") {
        c.fillStyle = "#13121a";
        for (const [x, y] of corners) {
          c.fillRect(Math.round(x) - 6, Math.round(y) - 1, 13, 3);
          c.fillRect(Math.round(x) - 1, Math.round(y) - 6, 3, 13);
        }
      }
    }
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          draw();
          const feed = canvas.captureStream(12);
          const track = feed.getVideoTracks()[0];
          if (document.body.dataset.hardware) {
            let zoom = 1;
            Object.defineProperties(track, {
              getCapabilities: { value: () => ({ zoom: { min: 1, max: 3 } }) },
              getSettings: { value: () => ({ zoom }) },
              applyConstraints: {
                value: async ({
                  advanced,
                }: {
                  advanced: { zoom: number }[];
                }) => {
                  zoom = advanced[0].zoom;
                  document.body.dataset.zoom = String(zoom);
                },
              },
            });
          }
          // Publica la escena completa en un solo paso. Así el lienzo no
          // depende de que WebKit vacíe la cola de dibujo entre capturas.
          let pixels: ImageData;
          function publish() {
            draw();
            pixels = c.getImageData(0, 0, canvas.width, canvas.height);
            c.putImageData(pixels, 0, 0);
          }
          document.addEventListener("cambiarEscena", publish);
          publish();
          const timer = window.setInterval(() => {
            if (track.readyState === "ended") {
              clearInterval(timer);
              document.removeEventListener("cambiarEscena", publish);
            } else {
              c.putImageData(pixels, 0, 0);
            }
          }, 85);
          return feed;
        },
      },
    });
  });
}
async function scene(page: Page, value: Scene, dx = 0) {
  await page.evaluate(
    ({ value, dx }) => {
      document.body.dataset.scene = value;
      document.body.dataset.dx = String(dx);
      document.dispatchEvent(new Event("cambiarEscena"));
    },
    { value, dx },
  );
}
const matrix = (page: Page) =>
  plane(page).evaluate((el) => (el as HTMLElement).style.transform);
const anchored = (page: Page) =>
  expect(dialog(page).getByText("Anclado", { exact: true })).toBeVisible({
    timeout: 8000,
  });

test("Cámara en vivo proyecta, retiene y recupera la hoja sin perder los pasos", async ({
  page,
}, info) => {
  await syntheticCamera(page);
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  await expect(button(page, "Libre")).toHaveAttribute("aria-pressed", "true");
  await expect(dialog(page).getByText("Paso 4 / 9")).toBeVisible();
  await button(page, "Hoja blanca").click();
  await anchored(page);
  const start = await matrix(page);
  expect(start).toMatch(/^matrix3d\(/);
  await expect(plane(page)).toHaveCSS("transform-origin", "0px 0px");
  await expect(plane(page)).toHaveCSS("overflow", "hidden");
  await width(page);
  await page.screenshot({ path: info.outputPath("hoja.png") });
  // Las cuatro esquinas de la capa se miden contra la cámara, no contra
  // la caja envolvente de la propia transformación.
  const error = await plane(page).evaluate((node) => {
    const el = node as HTMLElement;
    const rect = el.parentElement!.getBoundingClientRect();
    const scale = Math.max(rect.width / 400, rect.height / 360);
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return Math.max(
      ...[
        [0, 0, -0.39, 0.15],
        [1, 0, 0.39 * 0.84, 0.1],
        [1, 1, 0.39, 0.82],
        [0, 1, -0.39 * 0.8, 0.9],
      ].map(([u, v, x, y]) => {
        const p = m.transformPoint(
          new DOMPoint(u * el.offsetWidth, v * el.offsetHeight),
        );
        return Math.hypot(
          (p.x / p.w - rect.width / 2) / scale - 360 * x,
          (p.y / p.w - rect.height / 2) / scale - 360 * (y - 0.5),
        );
      }),
    );
  });
  expect(error).toBeLessThan(3);
  await button(page, "Ajustar encuadre").click();
  await expect(slider(page, "Escala")).toBeVisible();
  if (info.project.name === "móvil") {
    const box = (await stage(page).boundingBox())!;
    await pinch(page, box.x + box.width / 2, box.y + box.height / 2, 34, 52);
    await expect
      .poll(async () => Number(await slider(page, "Escala").inputValue()))
      .toBeGreaterThan(145);
  }
  await align(page);
  const adjusted = await matrix(page);
  await button(page, "Bloquear posición").click();
  const frozen = await image(page).getAttribute("style");
  await move(page, 55, 12);
  await expect(image(page)).toHaveAttribute("style", frozen!);
  await navigateSteps(page);
  await page.screenshot({ path: info.outputPath("ajustes.png") });
  await scene(page, "covered");
  await expect(plane(page)).toHaveCount(1);
  await scene(page, "paper", 11);
  await anchored(page);
  await expect.poll(() => matrix(page)).not.toBe(adjusted);
  await expect(image(page)).toHaveAttribute("style", frozen!);
  await scene(page, "blank");
  await expect(dialog(page).getByText("Buscando el anclaje…")).toBeVisible();
  await expect(plane(page)).toHaveCount(0);
  await page.evaluate(() => (document.body.dataset.rotated = "true"));
  await scene(page, "paper");
  await anchored(page);
  await expect(image(page)).toHaveAttribute("style", frozen!);
  expect(
    await plane(page).evaluate(
      (el) => new DOMMatrix(getComputedStyle(el).transform).m11,
    ),
  ).toBeLessThan(0);
  await scene(page, "blank");
  await button(page, "Recalibrar").click();
  await expect(plane(page)).toHaveCount(0);
  await expect(dialog(page).getByText("Buscando hoja…")).toBeVisible();
  await scene(page, "paper");
  await anchored(page);
  await button(page, "Libre").click();
  await expect(plane(page)).not.toHaveClass(/projected/);
  await width(page);
});

test("Marcar área admite cruces automáticas, toques, arrastre y recalibración", async ({
  page,
}, info) => {
  await syntheticCamera(page);
  await page.getByRole("button", { name: "Modo calco" }).click();
  await button(page, "Calcar Rostros").click();
  await button(page, "Dibujar con cámara").click();
  await button(page, "Hoja blanca").click();
  await anchored(page);
  await button(page, "Marcar área").click();
  await expect(dialog(page).getByText(/Dibuja 4 cruces/)).toBeVisible();
  await expect(dialog(page).getByText("Toca 4 esquinas (0/4)")).toBeVisible();
  await scene(page, "marks");
  await anchored(page);
  const original = await matrix(page);
  await scene(page, "marks", 9);
  await expect.poll(() => matrix(page)).not.toBe(original);
  await button(page, "Editar esquinas").click();
  await expect(dialog(page).locator(".surface-corner")).toHaveCount(4);
  await button(page, "Fijar área").click();
  await anchored(page);
  const manual = await matrix(page);
  await scene(page, "marks", 0);
  await expect.poll(() => matrix(page)).not.toBe(manual);
  await scene(page, "blank");
  await expect(dialog(page).getByText("Buscando el anclaje…")).toBeVisible();
  await expect(plane(page)).toHaveCount(0);
  await scene(page, "marks", 21);
  await anchored(page);
  await expect.poll(() => matrix(page)).not.toBe(manual);
  await scene(page, "blank");
  await expect(dialog(page).getByText("Buscando el anclaje…")).toBeVisible();
  await button(page, "Recalibrar").click();
  await expect(dialog(page).locator(".surface-corner")).toHaveCount(0);
  const box = (await stage(page).boundingBox())!;
  for (const [x, y] of [
    [0.22, 0.17],
    [0.8, 0.12],
    [0.77, 0.88],
    [0.19, 0.78],
  ]) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  }
  await expect(dialog(page).getByText("Toca 4 esquinas (4/4)")).toBeVisible();
  const corner = button(page, "Esquina 1");
  const before = await corner.getAttribute("style");
  await corner.hover();
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.31, box.y + box.height * 0.25, {
    steps: 6,
  });
  await page.mouse.up();
  expect(await corner.getAttribute("style")).not.toBe(before);
  await width(page);
  await page.screenshot({ path: info.outputPath("esquinas.png") });
  await button(page, "Fijar área").click();
  await expect(
    dialog(page).getByText("Sin contraste · Área fija"),
  ).toBeVisible();
  expect(await matrix(page)).toMatch(/^matrix3d\(/);
  await button(page, "Recalibrar").click();
  await expect(dialog(page).getByText("Toca 4 esquinas (0/4)")).toBeVisible();
  await width(page);
});

test("Graba solo los píxeles de la cámara y permite detener el vídeo con la pantalla bloqueada", async ({
  page,
}, info) => {
  await syntheticCamera(page);
  await scene(page, "blank");
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  const live = page.locator("video.live");
  await expect
    .poll(() => live.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThan(1);
  const supported = await page.evaluate(() => {
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }: ShareData) => files?.[0] instanceof File },
      share: {
        value: async ({ files }: ShareData) => {
          const file = files![0];
          document.body.dataset.shared = [file.name, file.type, file.size].join(
            "|",
          );
        },
      },
    });
    return (
      typeof MediaRecorder !== "undefined" &&
      [
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ].some((type) => MediaRecorder.isTypeSupported(type))
    );
  });
  await slider(page, "Opacidad").fill("100");
  await button(page, "Grabar").click();
  if (!supported) {
    expect(info.project.use.browserName).toBe("webkit");
    await expect(dialog(page).getByRole("alert")).toContainText(
      "Este navegador no permite grabar",
    );
    await button(page, "Cerrar aviso").click();
    await expect(image(page)).toBeVisible();
    return;
  }
  await expect(button(page, "Detener")).toBeVisible();
  await expect(dialog(page).locator("time")).toHaveText(/00:0[1-9]/);
  await button(page, "Paso siguiente").click();
  await expect(dialog(page).getByText("Paso 5 / 9")).toBeVisible();
  await expect(image(page)).toBeVisible();
  await slider(page, "Opacidad").fill("73");
  for (const name of ["Hoja blanca", "Marcar área", "Libre"]) {
    await button(page, name).click();
    await expect(button(page, "Detener")).toBeVisible();
  }
  await scene(page, "ink");
  await page.waitForTimeout(350);
  await button(page, "Pantalla completa").click();
  await expect(button(page, "Ir al paso 9")).toHaveCount(0);
  await button(page, "Paso siguiente").click();
  await button(page, "Bloquear pantalla").click();
  await expect(button(page, "Desbloquear")).toBeVisible();
  await expect(button(page, "Detener")).toBeEnabled();
  await page.screenshot({ path: info.outputPath("grabando.png") });
  await button(page, "Detener").click();
  const preview = page.getByRole("dialog", { name: "Tu grabación" });
  await expect(preview).toBeVisible();
  await page.screenshot({ path: info.outputPath("grabacion.png") });
  const player = preview.locator("video");
  await expect(player).toHaveAttribute("playsinline", "");
  await expect(player).toHaveAttribute("controls", "");
  // Decodifica el archivo real. Todo el campo debe ser azul salvo el trazo
  // negro al final. Incluye la zona del botón, la plantilla y las guías.
  const pixels = await player.evaluate(async (video: HTMLVideoElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 360;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    let frames = 0,
      bad = 0,
      blank = false,
      ink = false;
    const read = () => {
      c.drawImage(video, 0, 0);
      const data = c.getImageData(0, 0, 400, 360).data;
      const drawn = data[(180 * 400 + 200) * 4 + 2] < 60;
      ink ||= drawn;
      blank ||= !drawn;
      frames++;
      for (let y = 2; y < 360; y += 4)
        for (let x = 2; x < 400; x += 4) {
          const i = (y * 400 + x) * 4;
          const line = drawn && x >= 160 && x < 240 && y >= 168 && y < 192;
          const r = line ? 21 : 48,
            g = line ? 21 : 71,
            b = line ? 21 : 140;
          if (
            Math.max(
              Math.abs(data[i] - r),
              Math.abs(data[i + 1] - g),
              Math.abs(data[i + 2] - b),
            ) > 18
          )
            bad++;
        }
    };
    video.muted = true;
    await video.play();
    await new Promise<void>((resolve, reject) => {
      const timer = window.setInterval(read, 80);
      video.onended = () => {
        clearInterval(timer);
        read();
        resolve();
      };
      video.onerror = () =>
        reject(new Error("No se pudo reproducir la grabación"));
    });
    return {
      frames,
      bad,
      blank,
      ink,
      w: video.videoWidth,
      h: video.videoHeight,
    };
  });
  expect(pixels.frames).toBeGreaterThan(4);
  expect(pixels).toMatchObject({
    bad: 0,
    blank: true,
    ink: true,
    w: 400,
    h: 360,
  });
  const url = await player.getAttribute("src");
  const download = preview.getByRole("link", { name: "Descargar vídeo" });
  const name = await download.getAttribute("download");
  const blob = await player.evaluate(async (v: HTMLVideoElement) => {
    const b = await (await fetch(v.src)).blob();
    return { size: b.size, type: b.type };
  });
  expect(blob.size).toBeGreaterThan(500);
  expect(blob.type).toMatch(/^video\/(mp4|webm)$/);
  expect(name).toMatch(new RegExp("\\." + blob.type.slice(6) + "$"));
  await preview.getByRole("button", { name: "Guardar o compartir" }).click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-shared",
    [name, blob.type, blob.size].join("|"),
  );
  const file = page.waitForEvent("download");
  await download.click();
  expect((await file).suggestedFilename()).toBe(name);
  await preview.getByRole("button", { name: "Descartar" }).click();
  await expect(preview).toHaveCount(0);
  expect(
    await page.evaluate(
      async (src) =>
        fetch(src!).then(
          () => false,
          () => true,
        ),
      url,
    ),
  ).toBe(true);
  await button(page, "Desbloquear").press("Enter");
  await button(page, "Salir de pantalla completa").click();
  expect(
    await live.evaluate(
      (v: HTMLVideoElement) =>
        (v.srcObject as MediaStream).getVideoTracks()[0].readyState,
    ),
  ).toBe("live");
  await button(page, "Grabar").click();
  await expect(button(page, "Detener")).toBeVisible();
  await button(page, "Calco en pantalla").click();
  await expect(
    page.getByRole("dialog", { name: "¿Detener y guardar?" }),
  ).toBeVisible();
  await button(page, "Seguir grabando").click();
  await expect(button(page, "Detener")).toBeVisible();
  await expect(live).toHaveCount(1);
  await expect(preview).toHaveCount(0);
});

async function simulatedRecorder(page: Page, canvas = false) {
  await syntheticCamera(page);
  await page.evaluate((canvas) => {
    // El constructor comprueba la pista y fuerza la alternativa directa
    // cuando no se quiere simular un codificador de lienzo.
    const data = document.body.dataset;
    class Recorder {
      static isTypeSupported(type: string) {
        return type === "video/mp4";
      }
      state = "inactive";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      constructor(stream: MediaStream) {
        const video = document.querySelector<HTMLVideoElement>("video.live")!;
        const camera = video.srcObject as MediaStream;
        if (
          stream.getTracks().length !== 1 ||
          (stream.getVideoTracks()[0] === camera.getVideoTracks()[0]) === canvas
        )
          throw Error("Pista incorrecta");
      }
      start() {
        this.state = "recording";
        data.starts = String(Number(data.starts ?? 0) + 1);
      }
      stop() {
        this.state = "inactive";
        data.stops = String(Number(data.stops ?? 0) + 1);
        setTimeout(() => {
          this.ondataavailable?.({
            data: new Blob(["prueba"], { type: "video/mp4" }),
          });
          this.onstop?.();
        }, 30);
      }
    }
    Object.defineProperty(window, "MediaRecorder", { value: Recorder });
    Object.defineProperty(navigator, "canShare", { value: () => false });
  }, canvas);
}

test("El grabador simulado comparte la pista de cámara y se limpia al cerrar el estudio", async ({
  page,
}) => {
  await simulatedRecorder(page);
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  await button(page, "Hoja blanca").click();
  await anchored(page);
  await button(page, "Grabar").click();
  await button(page, "Ir al paso 9").click();
  await button(page, "Marcar área").click();
  await scene(page, "marks");
  await anchored(page);
  await button(page, "Bloquear pantalla").click();
  await button(page, "Paso anterior").click();
  await expect(dialog(page).locator(".trace-compact")).toContainText(
    "Paso 8 / 9",
  );
  await button(page, "Detener").click();
  const preview = page.getByRole("dialog", { name: "Tu grabación" });
  await expect(
    preview.getByRole("link", { name: "Descargar vídeo" }),
  ).toHaveAttribute("download", /\.mp4$/);
  await expect(
    preview.getByRole("button", { name: "Guardar o compartir" }),
  ).toHaveCount(0);
  await preview.getByRole("button", { name: "Cerrar grabación" }).click();
  await expect(
    preview.getByText("¿Descartar el vídeo sin guardarlo?"),
  ).toBeVisible();
  await preview.getByRole("button", { name: "Cancelar" }).click();
  await preview.getByRole("button", { name: "Descartar", exact: true }).click();
  await preview.getByRole("button", { name: "Sí, descartar" }).click();
  await button(page, "Desbloquear").press("Enter");
  await button(page, "Grabar").click();
  await button(page, "Volver").click();
  await expect(page.locator("body")).toHaveAttribute("data-stops", "1");
  await button(page, "Detener y ver vídeo").click();
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Descartar" }).click();
  await preview.getByRole("button", { name: "Sí, descartar" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-starts", "2");
  await expect(page.locator("body")).toHaveAttribute("data-stops", "2");
  await expect(
    page.getByRole("slider", { name: "Paso", exact: true }),
  ).toBeVisible();
  await expect(preview).toHaveCount(0);
});

test("El bloqueo mantiene los pasos, exige pulsar un segundo y conserva los ajustes al volver", async ({
  page,
  isMobile,
}) => {
  await page.getByRole("button", { name: "Modo calco" }).click();
  await button(page, "Calcar Animales").click();
  await expect(button(page, "Dibujo completo (paso 9)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "Desde el paso 1").click();
  await button(page, "Dibujar en pantalla").click();
  await expect(
    dialog(page).getByText("Traza las guías sin apretar."),
  ).toBeVisible();
  await dialog(page).getByText("Traza las guías sin apretar.").click();
  await button(page, "Mostrar consejos").click();
  await align(page);
  const initial = await image(page).getAttribute("style");
  await button(page, "Restablecer").click();
  await expect(slider(page, "Escala")).toHaveValue("100");
  await button(page, "Deshacer").click();
  await expect(image(page)).toHaveAttribute("style", initial!);
  await button(page, "Bloquear posición").click();
  await expect(slider(page, "Escala")).toBeDisabled();
  await move(page, 55, -12);
  await button(page, "Bloquear pantalla").click();
  await expect(button(page, "Paso anterior")).toBeDisabled();
  await button(page, "Paso siguiente").click();
  await expect(dialog(page).locator(".trace-compact")).toContainText(
    "Paso 2 / 9",
  );
  await expect(image(page)).toHaveAttribute("style", initial!);
  const unlock = button(page, "Desbloquear");
  const x = (await unlock.boundingBox())!.x;
  if (isMobile) await unlock.tap();
  else await unlock.click();
  await button(page, "Mover a la derecha").click();
  expect((await unlock.boundingBox())!.x).toBeGreaterThan(x);
  await unlock.hover();
  await page.mouse.down();
  await expect(unlock).toHaveAttribute("data-holding", "true");
  await expect(unlock).toHaveCount(0);
  await page.mouse.up();
  await expect(button(page, "Ajustar posición")).toBeVisible();
  await button(page, "Cambiar").click();
  await page.goBack();
  await expect(image(page)).toHaveAttribute("style", initial!);
  await expect(button(page, "Ajustar posición")).toBeVisible();
  await page.goBack();
  await expect(dialog(page).getByText("Plantillas para calcar")).toBeVisible();
  await button(page, "Calcar Animales").click();
  await expect(button(page, "Continuar en el paso 2")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "Dibujar en pantalla").click();
  await expect(image(page)).toHaveAttribute("style", initial!);
  await expect(dialog(page).getByText("Paso 2 / 9")).toBeVisible();
  await button(page, "Volver").click();
  await page.goBack();
  await expect(dialog(page)).toHaveCount(0);
});

test("El papel en pantalla conserva tamaño y centro al ampliar y solo se reajusta a petición", async ({
  page,
}) => {
  await fromStepFour(page);
  await button(page, "Dibujar en pantalla").click();
  // Chromium no permite redimensionar su ventana nativa en pantalla completa.
  // Probamos aquí la vista ampliada de iOS, y la API nativa en las otras pruebas.
  await page.evaluate(() =>
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      value: undefined,
    }),
  );
  const before = (await image(page).boundingBox())!;
  await button(page, "Pantalla completa").click();
  await expect(button(page, "Ajustar a la pantalla")).toBeVisible();
  const full = (await image(page).boundingBox())!;
  expect(full.width).toBe(before.width);
  expect(full.height).toBe(before.height);
  expect(Math.abs(full.y - before.y)).toBeLessThan(2);
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: height, height: width });
  await expect(stage(page)).toHaveCSS("width", height + "px");
  const rotated = (await image(page).boundingBox())!;
  expect(rotated.width).toBe(before.width);
  expect(rotated.height).toBe(before.height);
  await button(page, "Ajustar a la pantalla").click();
  await expect(plane(page)).toHaveCSS("width", height + "px");
  await expect(plane(page)).toHaveCSS("height", width + "px");
  await expect(button(page, "Ajustar a la pantalla")).toHaveCount(0);
});

test("La hoja simétrica se recupera, se corrige y se recalibra sin salir de pantalla completa", async ({
  page,
}) => {
  await syntheticCamera(page);
  await scene(page, "plain");
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  await button(page, "Hoja blanca").click();
  await anchored(page);
  await button(page, "Cambiar").click();
  await button(page, "Calcar Anime").click();
  await button(page, "Volver").click();
  await button(page, "Volver").click();
  await anchored(page);
  await expect(button(page, "Hoja blanca")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "Pantalla completa").click();
  await button(page, "Bloquear pantalla").click();
  await scene(page, "blank");
  await expect(
    dialog(page).getByText("Enseña las cuatro esquinas"),
  ).toBeVisible();
  await expect(button(page, "Recalibrar")).toBeEnabled();
  await scene(page, "plain", 9);
  await anchored(page);
  await button(page, "Girar 180°").click();
  await expect
    .poll(() =>
      plane(page).evaluate(
        (el) => new DOMMatrix(getComputedStyle(el).transform).m11,
      ),
    )
    .toBeLessThan(0);
  await scene(page, "blank");
  await button(page, "Recalibrar").click();
  await expect(dialog(page).getByText("Buscando hoja…")).toBeVisible();
  await expect(button(page, "Salir de pantalla completa")).toHaveCount(0);
  await button(page, "Desbloquear").press("Enter");
  await expect(button(page, "Salir de pantalla completa")).toBeVisible();
  await width(page);
});

test("Cambiar, deslizar hacia atrás o pasar a la pantalla protege el vídeo hasta guardarlo", async ({
  page,
}) => {
  await simulatedRecorder(page);
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  await button(page, "Hoja blanca").click();
  await anchored(page);
  await button(page, "Grabar").click();
  const ask = page.getByRole("dialog", { name: "¿Detener y guardar?" });
  const preview = page.getByRole("dialog", { name: "Tu grabación" });
  await button(page, "Cambiar").click();
  await ask.getByText("Seguir grabando").click();
  await page.goBack();
  await expect(ask).toBeVisible();
  await ask.getByText("Seguir grabando").click();
  await expect(button(page, "Detener")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-stops", /./);
  await button(page, "Calco en pantalla").click();
  await ask.getByText("Detener y ver vídeo").click();
  await expect(preview.getByRole("link")).toBeVisible();
  await page.goBack();
  await expect(
    preview.getByText("¿Descartar el vídeo sin guardarlo?"),
  ).toBeVisible();
  await preview.getByText("Cancelar").click();
  const download = page.waitForEvent("download");
  await preview.getByRole("link").click();
  await download;
  await preview.getByRole("button", { name: "Cerrar grabación" }).click();
  await expect(preview).toHaveCount(0);
  await expect(button(page, "Calco en pantalla")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("video.live")).toHaveCount(0);
});

test("La grabación sobrevive al segundo plano y al fin de la pista, y la cámara se puede reintentar", async ({
  page,
}) => {
  await simulatedRecorder(page);
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  const live = page.locator("video.live");
  const preview = page.getByRole("dialog", { name: "Tu grabación" });
  const playing = () =>
    expect
      .poll(() =>
        live.evaluate(
          (v: HTMLVideoElement) => !!v.srcObject && v.readyState >= 2,
        ),
      )
      .toBe(true);
  for (const reason of ["oculta", "fin"]) {
    await playing();
    await button(page, "Grabar").click();
    await expect(button(page, "Detener")).toBeVisible();
    if (reason === "oculta") {
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          value: true,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await expect
        .poll(() =>
          live.evaluate((v: HTMLVideoElement) => v.srcObject === null),
        )
        .toBe(true);
      await page.evaluate(() => {
        Reflect.deleteProperty(document, "hidden");
        document.dispatchEvent(new Event("visibilitychange"));
      });
    } else {
      await live.evaluate((v: HTMLVideoElement) =>
        (v.srcObject as MediaStream)
          .getVideoTracks()[0]
          .dispatchEvent(new Event("ended")),
      );
    }
    await expect(preview.getByRole("link")).toHaveAttribute(
      "download",
      /\.mp4$/,
    );
    expect(
      await preview
        .locator("video")
        .evaluate(async (v: HTMLVideoElement) => (await fetch(v.src)).text()),
    ).toBe("prueba");
    await preview.getByText("Descartar", { exact: true }).click();
    await preview.getByText("Sí, descartar").click();
  }
  await expect(dialog(page).getByRole("alert")).toContainText(
    "No hay una cámara disponible",
  );
  await button(page, "Reintentar").click();
  await playing();
  await expect(button(page, "Grabar")).toBeEnabled();
  await expect(page.locator("body")).toHaveAttribute("data-stops", "2");
});

test("El zoom óptico se aplica a la pista sin duplicarlo en la vista", async ({
  page,
}) => {
  await syntheticCamera(page);
  await page.evaluate(() => (document.body.dataset.hardware = "sí"));
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  await button(page, "2x").click();
  await expect(page.locator("body")).toHaveAttribute("data-zoom", "2");
  await expect(page.locator("video.live")).toHaveCSS(
    "transform",
    "matrix(1, 0, 0, 1, 0, 0)",
  );
  await expect(dialog(page).getByText(/sin el zoom/)).toHaveCount(0);
  await button(page, "Bloquear posición").click();
  await expect(button(page, "0,5x")).toBeDisabled();
  await expect(button(page, "1x")).toBeDisabled();
  await button(page, "Ajustar posición").click();
  await button(page, "1x").click();
  await expect(page.locator("body")).toHaveAttribute("data-zoom", "1");
});

test("El vídeo se ve a través del blanco de la acuarela, conserva el color y admite mirar el papel", async ({
  page,
}) => {
  await syntheticCamera(page);
  await scene(page, "blank");
  // Una hoja blanca con una pincelada roja en el centro. Comprobamos los
  // píxeles finales del navegador, incluido el vídeo detrás de la plantilla.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("trazo-base", 1);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 300;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 300, 300);
    ctx.fillStyle = "#ff2000";
    ctx.fillRect(125, 125, 50, 50);
    const src = canvas.toDataURL();
    const tx = db.transaction("dibujos", "readwrite");
    tx.objectStore("dibujos").put({
      id: 42,
      cat: "animal",
      style: "Acuarela",
      photo: src,
      frames: Array(9).fill(src),
      source: "IA",
    });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  });
  await page.getByRole("button", { name: "Galería", exact: true }).click();
  await page.getByRole("button", { name: "Mis dibujos" }).click();
  await page.getByRole("button", { name: /Abrir Animales/ }).click();
  await page.getByRole("button", { name: "Calcar", exact: true }).click();
  await button(page, "Dibujar con cámara").click();
  await slider(page, "Opacidad").fill("100");
  await expect
    .poll(() =>
      page
        .locator("video.live")
        .evaluate((v: HTMLVideoElement) => v.readyState),
    )
    .toBeGreaterThan(1);
  const checkPixels = async (color: number[], paper: number[]) => {
    const shot = await loadImage(await stage(page).screenshot());
    const ctx = createCanvas(shot.width, shot.height).getContext("2d");
    ctx.drawImage(shot, 0, 0);
    function check(x: number, expected: number[]) {
      const data = ctx.getImageData(
        Math.round(x),
        Math.round(shot.height / 2),
        1,
        1,
      ).data;
      expected.forEach((v, i) =>
        expect(Math.abs(data[i] - v)).toBeLessThan(12),
      );
    }
    check(shot.width / 2, color);
    check(shot.width / 2 + Math.min(shot.width, shot.height) * 0.18, paper);
  };
  const blue = [48, 71, 140],
    red = [255, 32, 0];
  await expect(image(page)).toHaveAttribute("src", /^blob:/);
  await image(page).evaluate((img: HTMLImageElement) => img.decode());
  await checkPixels(red, blue);
  const peek = button(page, "Mantén pulsado para ver tu papel");
  await peek.hover();
  await page.mouse.down();
  await expect(image(page)).toHaveCSS("opacity", "0");
  await checkPixels(blue, blue);
  await page.mouse.up();
  await expect(image(page)).toHaveCSS("opacity", "1");
  await button(page, "Marcar área").click();
  const box = (await stage(page).boundingBox())!;
  for (const [x, y] of [
    [0.2, 0.2],
    [0.8, 0.2],
    [0.8, 0.8],
    [0.2, 0.8],
  ])
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  await button(page, "Fijar área").click();
  await expect(image(page)).toHaveAttribute("src", /^blob:/);
  await image(page).evaluate((img: HTMLImageElement) => img.decode());
  await checkPixels(red, blue);
  await button(page, "Libre").click();
  await button(page, "2x").click();
  await expect(dialog(page).getByText(/sin el zoom de pantalla/)).toBeVisible();

  await button(page, "Cambiar").click();
  await button(page, "Calca una foto").click();
  const photo = createCanvas(300, 300);
  const ctx = photo.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 300, 300);
  ctx.fillStyle = "#ff2000";
  ctx.fillRect(125, 125, 50, 50);
  await dialog(page)
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "foto.png",
      mimeType: "image/png",
      buffer: photo.toBuffer("image/png"),
    });
  await button(page, "Dibujar con cámara").click();
  await slider(page, "Opacidad").fill("100");
  await expect
    .poll(() =>
      page
        .locator("video.live")
        .evaluate((v: HTMLVideoElement) => v.readyState),
    )
    .toBeGreaterThan(1);
  await checkPixels(red, [255, 255, 255]);
});

test("En pantalla completa se puede delimitar el papel, mover el dibujo en su plano y editar las esquinas", async ({
  page,
}) => {
  await simulatedRecorder(page);
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  await button(page, "Pantalla completa").click();
  const settings = button(page, "Ajustes");
  await settings.click();
  await button(page, "Hoja blanca").click();
  await anchored(page);
  await button(page, "Grabar").click();
  await settings.click();
  const status = (await dialog(page).locator(".surface-status").boundingBox())!;
  const pill = (await dialog(page).locator(".record-pill").boundingBox())!;
  expect(status.y).toBeGreaterThan(pill.y + pill.height);
  const before = await matrix(page);
  await button(page, "Mover abajo").click();
  await expect(image(page)).toHaveAttribute("style", /translate\(0%, 0.5%\)/);
  expect(await matrix(page)).toBe(before);
  await button(page, "Bloquear posición").click();
  await expect(button(page, "Mover arriba")).toBeDisabled();
  await button(page, "Ajustar posición").click();
  await scene(page, "blank");
  await button(page, "Marcar área").click();
  await expect(settings).toHaveAttribute("aria-expanded", "false");
  await expect(dialog(page).getByText("Toca 4 esquinas (0/4)")).toBeVisible();
  const box = (await stage(page).boundingBox())!;
  for (const [x, y] of [
    [0.28, 0.31],
    [0.72, 0.31],
    [0.79, 0.71],
    [0.21, 0.71],
  ])
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  await button(page, "Fijar área").click();
  await expect(plane(page)).toHaveClass(/projected/);
  await settings.click();
  await button(page, "Editar esquinas").click();
  await expect(dialog(page).locator(".surface-corner")).toHaveCount(4);
  await button(page, "Fijar área").click();
  await settings.click();
  await button(page, "Recalibrar").click();
  await expect(dialog(page).getByText("Toca 4 esquinas (0/4)")).toBeVisible();
  await settings.click();
  await button(page, "Libre").click();
  await expect(plane(page)).not.toHaveClass(/projected/);
  await expect(button(page, "Salir de pantalla completa")).toBeVisible();
});

test("Libre compensa la cámara al bloquear la posición sin mover los ajustes ni interrumpir el vídeo", async ({
  page,
}) => {
  await simulatedRecorder(page, true);
  await scene(page, "desk");
  await fromStepFour(page);
  await button(page, "Dibujar con cámara").click();
  await button(page, "2x").click();
  await expect(page.locator("video.live")).toHaveCSS(
    "transform",
    "matrix(2, 0, 0, 2, 0, 0)",
  );
  await button(page, "Bloquear posición").click();
  await expect(plane(page)).toHaveAttribute("style", /scale\(1\)/);
  const original = await image(page).getAttribute("style");
  const box = (await stage(page).boundingBox())!;
  const shift = () =>
    plane(page).evaluate((node) => {
      const m = new DOMMatrix(getComputedStyle(node).transform);
      const center = node.clientWidth / 2;
      return m.m41 + (m.a - 1) * center;
    });
  const expected = 12 * 2 * Math.max(box.width / 400, box.height / 360);
  await button(page, "Grabar").click();
  await expect(button(page, "Detener")).toBeVisible();
  await scene(page, "desk", 12);
  await expect
    .poll(async () => Math.abs((await shift()) - expected))
    .toBeLessThan(expected * 0.15);
  await button(page, "Paso siguiente").click();
  await expect(image(page)).toHaveAttribute("style", original!);
  await scene(page, "desk");
  await expect
    .poll(async () => Math.abs(await shift()))
    .toBeLessThan(expected * 0.15);
  await button(page, "Ajustar posición").click();
  await expect.poll(() => matrix(page)).toBe("");
  await button(page, "Marcar área").click();
  await scene(page, "marks");
  await anchored(page);
  await expect(button(page, "Detener")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-starts", "1");
});
