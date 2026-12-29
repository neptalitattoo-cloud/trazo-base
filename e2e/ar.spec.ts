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

type Scene = "paper" | "marks" | "blank" | "covered" | "ink";
async function syntheticCamera(page: Page) {
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 360;
    const c = canvas.getContext("2d")!;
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
          const feed = canvas.captureStream(20);
          const [track] = feed.getVideoTracks();
          // En WebKit el flujo puede tardar en activarse. Mantén la fuente
          // mientras la pista exista, también durante el arranque del vídeo.
          function paint() {
            if (track.readyState === "ended") return;
            draw();
            requestAnimationFrame(paint);
          }
          requestAnimationFrame(paint);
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
    },
    { value, dx },
  );
}
const matrix = (page: Page) =>
  plane(page).evaluate((el) => (el as HTMLElement).style.transform);
const anchored = (page: Page) =>
  expect(dialog(page).getByText("Anclado", { exact: true })).toBeVisible({
    timeout: 15000,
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
  await button(page, "Desbloquear").click();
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
  await expect(live).toHaveCount(0);
  await expect(preview).toHaveCount(0);
});

test("El grabador simulado comparte la pista de cámara y se limpia al cerrar el estudio", async ({
  page,
}) => {
  await syntheticCamera(page);
  await page.evaluate(() => {
    // Permite verificar también el ciclo de vida en WebKit sin codificador.
    // La prueba anterior decodifica el archivo del MediaRecorder real.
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
          stream.getVideoTracks()[0] !== camera.getVideoTracks()[0]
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
  });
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
  await button(page, "Detener").click();
  const preview = page.getByRole("dialog", { name: "Tu grabación" });
  await expect(
    preview.getByRole("link", { name: "Descargar vídeo" }),
  ).toHaveAttribute("download", /\.mp4$/);
  await expect(
    preview.getByRole("button", { name: "Guardar o compartir" }),
  ).toHaveCount(0);
  await preview.getByRole("button", { name: "Cerrar grabación" }).click();
  await button(page, "Desbloquear").click();
  await button(page, "Grabar").click();
  await button(page, "Volver").click();
  await expect(page.locator("body")).toHaveAttribute("data-starts", "2");
  await expect(page.locator("body")).toHaveAttribute("data-stops", "2");
  await expect(
    page.getByRole("slider", { name: "Paso", exact: true }),
  ).toBeVisible();
  await expect(preview).toHaveCount(0);
});
