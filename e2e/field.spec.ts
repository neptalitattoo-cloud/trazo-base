import { expect, test, type Page } from "@playwright/test";

const room = (page: Page) => page.getByRole("dialog", { name: "Modo calco" });
const button = (page: Page, name: string) =>
  room(page).getByRole("button", { name, exact: true });
const slider = (page: Page, name: string) =>
  room(page).getByRole("slider", { name, exact: true });
const art = (page: Page) => room(page).getByAltText("Plantilla para calcar");

test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Modo calco", exact: true }).click();
  await button(page, "Calcar Animales").click();
  await button(page, "Desde el paso 1").click();
});

// Dos cámaras en vertical. Rojo durante la pausa, azul en 1x, verde en 0,5x.
// Se observa el lienzo que se entrega al codificador sin incorporarlo al DOM.
async function cameraRig(
  page: Page,
  kind: "unified" | "dual" | "none" | "raw" | "triple" | "virtual" | "refused",
) {
  await page.evaluate((kind) => {
    const data = document.body.dataset;
    const capture = HTMLCanvasElement.prototype.captureStream;
    const cameras = [
      { kind: "videoinput", label: "Back Camera", deviceId: "normal" },
      {
        kind: "videoinput",
        label: "Cámara trasera ultra gran angular",
        deviceId: "amplia",
      },
    ];
    const virtual = ["triple", "virtual", "refused"].includes(kind);
    if (virtual) {
      if (kind === "virtual") cameras.pop();
      cameras.push({
        kind: "videoinput",
        label: "Back Triple Camera",
        deviceId: "triple",
      });
    }
    let camera: MediaStreamTrack | undefined;
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        enumerateDevices: async () => {
          if (!camera) throw Error("Falta el permiso");
          return virtual || kind === "dual" || kind === "raw"
            ? cameras
            : cameras.slice(0, 1);
        },
        getUserMedia: async ({
          video,
        }: {
          video: { deviceId?: { exact: string } };
        }) => {
          if (camera && camera.readyState !== "ended")
            throw Error("Dos cámaras a la vez");
          const deviceId =
            video.deviceId?.exact ?? (virtual ? "triple" : "normal");
          if (deviceId === "normal" && kind === "refused") {
            data.refused = String(Number(data.refused ?? 0) + 1);
            throw Error("No disponible");
          }
          const canvas = document.createElement("canvas");
          canvas.width = 1080;
          canvas.height = 1920;
          const c = canvas.getContext("2d")!;
          const stream = capture.call(canvas, 0);
          const track =
            stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
          camera = track;
          let zoom = 1,
            focusMode = "continuous";
          Object.defineProperties(track, {
            getSettings: {
              value: () => ({ zoom, deviceId, focusMode, focusDistance: 3 }),
            },
            getCapabilities: {
              value: () =>
                kind === "unified" || deviceId === "triple"
                  ? { zoom: { min: 0.5, max: 3 } }
                  : virtual && deviceId === "normal"
                    ? {
                        zoom: { min: 1, max: 2 },
                        focusMode: ["manual", "continuous"],
                        focusDistance: { min: 0, max: 10 },
                      }
                    : {},
            },
            applyConstraints: {
              value: async ({
                advanced,
              }: {
                advanced: { zoom: number; focusMode?: string }[];
              }) => {
                if (advanced[0].focusMode)
                  data.focus = focusMode = advanced[0].focusMode;
                zoom = advanced[0].zoom;
                data.zoom = String(zoom);
              },
            },
          });
          function draw() {
            if (track.readyState === "ended") return clearInterval(timer);
            c.fillStyle = data.red
              ? "#de2121"
              : deviceId === "amplia" || zoom < 1
                ? "#229449"
                : "#30478c";
            c.fillRect(0, 0, 1080, 1920);
            track.requestFrame();
          }
          const timer = window.setInterval(draw, 50);
          draw();
          data.lens = deviceId;
          data.opens = String(Number(data.opens ?? 0) + 1);
          return stream;
        },
      },
    });
    let recording: CanvasRenderingContext2D | null = null;
    HTMLCanvasElement.prototype.captureStream = function (rate) {
      if (kind === "raw") throw Error("Sin captura de lienzo");
      recording = this.getContext("2d");
      data.rate = String(rate);
      data.size = [this.width, this.height].join("x");
      return capture.call(this, rate);
    };
    document.addEventListener("leerLienzo", () => {
      if (!recording) return;
      const pixel = recording.getImageData(
        recording.canvas.width / 2,
        recording.canvas.height / 2,
        1,
        1,
      ).data;
      data.pixel = pixel[0] > 110 ? "rojo" : pixel[1] > 110 ? "verde" : "azul";
    });
    // Este WebKit de Linux no incluye MediaRecorder. En ese caso mantenemos
    // el flujo de vídeo real hasta la entrada del codificador simulado.
    const Native = window.MediaRecorder;
    const simulate =
      !Native ||
      !["video/mp4", "video/webm"].some((t) => Native.isTypeSupported(t));
    data.simulated = String(simulate);
    class Recorder {
      static isTypeSupported(type: string) {
        return type === "video/mp4";
      }
      state = "inactive";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      start() {
        this.state = "recording";
      }
      pause() {
        this.state = "paused";
      }
      resume() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        setTimeout(() => {
          this.ondataavailable?.({
            data: new Blob(["grabación"], { type: "video/mp4" }),
          });
          this.onstop?.();
        });
      }
    }
    const Encoder = simulate ? Recorder : Native;
    Object.defineProperty(window, "MediaRecorder", {
      value: new Proxy(Encoder, {
        construct(target, args) {
          const [stream, options] = args;
          const encoder = Reflect.construct(target, args);
          data.bitrate = String(options.videoBitsPerSecond);
          data.track =
            stream.getVideoTracks()[0] === camera ? "cámara" : "lienzo";
          data.recorders = String(Number(data.recorders ?? 0) + 1);
          return encoder;
        },
      }),
    });
  }, kind);
  await button(page, "Dibujar con cámara").click();
  await expect
    .poll(() =>
      page
        .locator("video.live")
        .evaluate((v: HTMLVideoElement) => [
          v.videoWidth,
          v.videoHeight,
          v.readyState >= 2,
        ]),
    )
    .toEqual([1080, 1920, true]);
}

test("Ajustes en pantalla completa, posición y flechas sobre la lámina", async ({
  page,
}) => {
  await page.evaluate(() => {
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      value: undefined,
    });
  });
  await button(page, "Dibujar en pantalla").click();
  await button(page, "Mover arriba").click();
  await expect(art(page)).toHaveAttribute("style", /translate\(0%, -0.5%\)/);
  await button(page, "Pantalla completa").click();
  await expect(slider(page, "Escala")).toHaveCount(0);
  await button(page, "Ajustes").click();
  await button(page, "Mover a la derecha").click();
  await expect(art(page)).toHaveAttribute("style", /translate\(0.5%, -0.5%\)/);
  await button(page, "Voltear").click();
  await button(page, "0,5x").click();
  await expect(slider(page, "Escala")).toHaveValue("50");
  await slider(page, "Girar").fill("28");
  await slider(page, "Opacidad").fill("70");
  await button(page, "Bloquear posición").click();
  await expect(button(page, "Mover abajo")).toBeDisabled();
  await expect(button(page, "2x")).toBeDisabled();
  await button(page, "Ajustes").click();
  await expect(art(page)).toHaveAttribute(
    "style",
    /rotate\(28deg\) scaleX\(-1\)/,
  );
  await expect(art(page)).toHaveCSS("opacity", "0.7");
  const bounds = await button(page, "Bloquear pantalla").boundingBox();
  expect(bounds!.y + bounds!.height).toBeLessThan(
    page.viewportSize()!.height - 10,
  );
  // Barra superpuesta en iOS antes de que el navegador actualice 100dvh.
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { value: innerHeight - 65 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect
    .poll(
      async () => (await button(page, "Bloquear pantalla").boundingBox())!.y,
    )
    .toBeLessThan(bounds!.y - 60);
});

test("Libre corrige la perspectiva, pide el sensor al tocar y avisa si faltan el permiso o el 0,5x", async ({
  page,
}) => {
  await cameraRig(page, "none");
  await page.evaluate(() => {
    Object.defineProperty(window, "DeviceOrientationEvent", {
      value: class {
        static async requestPermission() {
          const data = document.body.dataset;
          data.asked = "sí";
          if (!data.granted) return "denied";
          setTimeout(
            () =>
              window.dispatchEvent(
                Object.assign(new Event("deviceorientation"), {
                  beta: 34,
                  gamma: -34,
                }),
              ),
            100,
          );
          return "granted";
        }
      },
    });
  });
  const body = page.locator("body");
  await button(page, "0,5x").click();
  await expect(
    room(page).getByText(/no da acceso a la cámara de 0,5x/),
  ).toBeVisible();
  await expect(button(page, "1x")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("video.live")).toHaveCSS(
    "transform",
    "matrix(1, 0, 0, 1, 0, 0)",
  );
  await button(page, "Perspectiva").click();
  await slider(page, "Inclinación").fill("40");
  await expect(page.locator(".trace-plane")).toHaveAttribute(
    "style",
    /matrix3d/,
  );
  await expect(body).not.toHaveAttribute("data-asked", /./);
  await button(page, "Usar inclinación del teléfono").click();
  await expect(
    room(page).getByText(/Ajusta la inclinación a mano/),
  ).toBeVisible();
  await body.evaluate((el) => (el.dataset.granted = "sí"));
  await button(page, "Usar inclinación del teléfono").click();
  await expect(slider(page, "Inclinación")).toHaveValue(/^-?34$/);
  await button(page, "Pantalla completa").click();
  await button(page, "Ajustes").click();
  await button(page, "Perspectiva").click();
  await expect(slider(page, "Inclinación")).toHaveValue(/^-?34$/);
  await slider(page, "Inclinación").fill("0");
  await expect(page.locator(".trace-plane")).not.toHaveAttribute(
    "style",
    /matrix3d/,
  );
});

test("La cámara unificada usa 0,5x y 2x sin cambiar de pista ni aplicar zoom doble", async ({
  page,
}) => {
  await cameraRig(page, "unified");
  for (const [label, value] of [
    ["0,5x", "0.5"],
    ["2x", "2"],
    ["1x", "1"],
  ]) {
    await button(page, label).click();
    await expect(page.locator("body")).toHaveAttribute("data-zoom", value);
    await expect(page.locator("video.live")).toHaveCSS(
      "transform",
      "matrix(1, 0, 0, 1, 0, 0)",
    );
  }
  await expect(page.locator("body")).toHaveAttribute("data-opens", "1");
});

for (const kind of ["triple", "virtual"] as const) {
  test(`Usa la cámara principal y vuelve a ella al dejar 0,5x (${kind})`, async ({
    page,
  }) => {
    await cameraRig(page, kind);
    const body = page.locator("body");
    await expect(body).toHaveAttribute("data-lens", "normal");
    await expect(body).toHaveAttribute("data-opens", "2");
    await button(page, "2x").click();
    await expect(body).toHaveAttribute("data-zoom", "2");
    await button(page, "Bloquear posición").click();
    await expect(body).toHaveAttribute("data-focus", "manual");
    await expect(body).toHaveAttribute("data-zoom", "2");
    await button(page, "Ajustar posición").click();
    await expect(body).toHaveAttribute("data-focus", "continuous");
    await button(page, "Grabar").click();
    await expect(body).toHaveAttribute("data-track", "lienzo");
    await button(page, "0,5x").click();
    await expect(body).toHaveAttribute(
      "data-lens",
      kind === "triple" ? "amplia" : "triple",
    );
    if (kind === "virtual")
      await expect(body).toHaveAttribute("data-zoom", "0.5");
    await button(page, "1x").click();
    await expect(body).toHaveAttribute("data-lens", "normal");
    await expect(body).toHaveAttribute("data-opens", "4");
    await expect(body).toHaveAttribute("data-recorders", "1");
    await expect(button(page, "Detener")).toBeVisible();
  });
}

test("Si falla el cambio a la principal, recupera el vídeo sin repetir la petición", async ({
  page,
}) => {
  await cameraRig(page, "refused");
  const body = page.locator("body");
  await expect(body).toHaveAttribute("data-lens", "triple");
  await button(page, "2x").click();
  await expect(body).toHaveAttribute("data-zoom", "2");
  await expect(body).toHaveAttribute("data-refused", "1");
  await expect(body).toHaveAttribute("data-opens", "2");
});

test("Sin captura de lienzo conserva la pista original y evita cambiarla durante la grabación", async ({
  page,
}) => {
  await cameraRig(page, "raw");
  await button(page, "Grabar").click();
  await expect(page.locator("body")).toHaveAttribute("data-track", "cámara");
  await button(page, "0,5x").click();
  await expect(room(page).getByText(/Detén la grabación antes/)).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-opens", "1");
  await expect(button(page, "Detener")).toBeVisible();
});

test("Un vídeo vertical ligero sin plantilla sobrevive a Solo dibujo, pausa, cambio de lente y bloqueo mínimo", async ({
  page,
}) => {
  test.setTimeout(50000);
  await cameraRig(page, "dual");
  const body = page.locator("body");
  const pixel = () =>
    body.evaluate((el) => {
      document.dispatchEvent(new Event("leerLienzo"));
      return el.dataset.pixel;
    });
  await button(page, "Pantalla completa").click();
  await button(page, "Solo dibujo").click();
  await expect(page.locator(".drawing-paper")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await expect(art(page)).toHaveCSS("opacity", "1");
  await button(page, "Grabar").click();
  await expect(button(page, "Pausar")).toBeVisible();
  await expect(body).toHaveAttribute("data-size", "720x1280");
  await expect(body).toHaveAttribute("data-track", "lienzo");
  await expect(body).toHaveAttribute("data-bitrate", "1500000");
  await expect(body).toHaveAttribute("data-rate", "24");
  await expect.poll(pixel).toBe("azul");
  await expect(room(page).locator("time")).toHaveText(/00:0[1-9]/);
  await button(page, "Pausar").click();
  await expect(button(page, "Reanudar")).toBeVisible();
  const frozen = await room(page).locator("time").textContent();
  await body.evaluate((el) => (el.dataset.red = "sí"));
  await page.waitForTimeout(1250);
  expect(await pixel()).toBe("azul");
  await expect(room(page).locator("time")).toHaveText(frozen!);
  await body.evaluate((el) => delete el.dataset.red);
  await button(page, "Ajustes").click();
  await button(page, "0,5x").click();
  await expect(body).toHaveAttribute("data-lens", "amplia");
  await button(page, "Ajustes").click();
  await button(page, "Reanudar").click();
  await expect.poll(pixel).toBe("verde");
  await expect(room(page).locator("time")).not.toHaveText(frozen!);
  await button(page, "Volver a la cámara").click();
  await expect(page.locator(".drawing-paper")).toHaveCount(0);
  await button(page, "Ajustes").click();
  await button(page, "1x").click();
  await expect.poll(pixel).toBe("azul");
  await button(page, "Bloquear pantalla").click();
  await button(page, "Solo grabación").click();
  await expect(room(page).getByRole("button")).toHaveCount(2);
  await expect(button(page, "Desbloquear")).toHaveCount(0);
  await button(page, "Pausar").click();
  await button(page, "Reanudar").click();
  await room(page).locator(".trace-stage").click();
  await expect(button(page, "Desbloquear")).toBeVisible();
  await expect(button(page, "Ajustes")).toHaveCount(0);
  await button(page, "Solo grabación").click();
  await button(page, "Detener").click();
  const preview = page.getByRole("dialog", { name: "Tu grabación" });
  await expect(
    preview.getByRole("link", { name: "Descargar vídeo" }),
  ).toHaveCount(1);
  await expect(body).toHaveAttribute("data-recorders", "1");
  await expect(body).toHaveAttribute("data-opens", "3");
  if ((await body.getAttribute("data-simulated")) === "true") {
    expect(test.info().project.name).toBe("iPad");
    return;
  }
  // Decodifica el archivo entero. Las únicas superficies admitidas son las
  // dos cámaras de color uniforme. El fondo blanco y la pausa roja no aparecen.
  const result = await preview
    .locator("video")
    .evaluate(async (video: HTMLVideoElement) => {
      video.muted = true;
      await video.play();
      const canvas = document.createElement("canvas");
      canvas.width = 72;
      canvas.height = 128;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const seen = new Set<string>();
      const sample = () => {
        ctx.drawImage(video, 0, 0, 72, 128);
        const data = ctx.getImageData(0, 0, 72, 128).data;
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
          const matches = (x: number, y: number, z: number) =>
            Math.max(Math.abs(r - x), Math.abs(g - y), Math.abs(b - z)) < 18;
          seen.add(
            matches(48, 71, 140)
              ? "azul"
              : matches(34, 148, 73)
                ? "verde"
                : "otro",
          );
        }
      };
      await new Promise<void>((resolve, reject) => {
        const timer = window.setInterval(sample, 60);
        video.onended = () => {
          clearInterval(timer);
          sample();
          resolve();
        };
        video.onerror = () => reject(Error("No se pudo leer el vídeo"));
      });
      return {
        size: [video.videoWidth, video.videoHeight],
        colors: [...seen].sort(),
      };
    });
  expect(result).toEqual({ size: [720, 1280], colors: ["azul", "verde"] });
});
