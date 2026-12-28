import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createCanvas, Image, loadImage } from "@napi-rs/canvas";
import { charge, estimate, simulated, packs } from "../src/billing";
import { categories, categoryFor, stepsFor } from "../src/catalog";
import { pencil, splitSheet } from "../src/engine";
import {
  generate,
  defaults,
  request,
  restoreKeys,
  drawingStyles,
  sendsPhoto,
} from "../src/providers";
beforeAll(() => {
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
  vi.stubGlobal("Image", Image);
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("Acceso externo prohibido");
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());
describe("Motor de lápiz", () => {
  it("detecta el borde y conserva la luminosidad", () => {
    const pixels = new Uint8ClampedArray(100 * 4).fill(255);
    pixels.fill(0, 200);
    const { edge, gray } = pencil(pixels, 10);
    expect(edge[55]).toBeGreaterThan(0);
    expect(gray[55]).toBe(255);
    expect(edge[33]).toBe(0);
  });
  it("recorta nueve celdas ordenadas de izquierda a derecha por filas", async () => {
    const sheet = createCanvas(90, 90),
      c = sheet.getContext("2d");
    for (let i = 0; i < 9; i++) {
      c.fillStyle = "rgb(" + i * 25 + ",0,0)";
      c.fillRect((i % 3) * 30, Math.floor(i / 3) * 30, 30, 30);
    }
    const cells = splitSheet(sheet as unknown as HTMLCanvasElement);
    expect(cells).toHaveLength(9);
    for (const [i, s] of cells.entries()) {
      const img = await loadImage(s);
      expect(img.width).toBe(30);
      c.drawImage(img, 0, 0);
      expect(
        Math.abs(c.getImageData(15, 15, 1, 1).data[0] - i * 25),
      ).toBeLessThan(4);
    }
  });
  it.each(categories)("ofrece nueve instrucciones para $name", (c) => {
    expect(new Set(c.steps).size).toBe(9);
  });
});
describe("Adaptadores sin clave", () => {
  it.each(defaults)("$name genera nueve vistas sin red", async (p) => {
    const c = createCanvas(100, 100),
      ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 100, 100);
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, 45, 75);
    const frames = await generate(
      p,
      request(c.toDataURL(), categories[defaults.indexOf(p)]),
    );
    expect(new Set(frames).size).toBe(9);
    expect(fetch).not.toHaveBeenCalled();
  });
});
describe("Monedero", () => {
  it("carga el paquete y descuenta una moneda", async () => {
    let value = await simulated.purchase(packs[0]);
    await charge(
      value,
      (n) => (value += n),
      async () => true,
    );
    expect(value).toBe(7);
  });
  it("devuelve una moneda al fallar", async () => {
    const changes: number[] = [];
    await expect(
      charge(
        1,
        (n) => changes.push(n),
        () => generate(defaults[0], request("", categories[0]), true),
      ),
    ).rejects.toThrow();
    expect(changes).toEqual([-1, 1]);
  });
  it("bloquea la generación sin saldo", async () => {
    const run = vi.fn();
    await expect(charge(0, vi.fn(), run)).rejects.toThrow("Saldo insuficiente");
    expect(run).not.toHaveBeenCalled();
  });
  it("calcula el margen después de la comisión del 15 %", () => {
    const cost = estimate(0.3, 0.9, 0.2);
    expect(cost.eur).toBeCloseTo(0.27);
    expect(cost.suggested).toBe(2);
    expect(cost.margin).toBeCloseTo(0.07);
    expect(estimate(0, 1, 0.2).margin).toBe(0);
  });
});
describe("Contratos HTTP con respuestas simuladas", () => {
  it.each(defaults.slice(0, 3))(
    "$name envía credenciales y recorta la lámina",
    async (p) => {
      const canvas = createCanvas(90, 90);
      const photo = canvas.toDataURL("image/jpeg");
      const data = photo.split(",")[1];
      const input = request(photo, categories[1], true, drawingStyles[5]);
      const gemini = p.name === "Google Gemini",
        openai = p.name === "OpenAI Images";
      const mock = vi.mocked(fetch);
      if (openai)
        mock.mockResolvedValueOnce(
          new Response(canvas.toBuffer("image/jpeg") as unknown as BodyInit),
        );
      mock.mockResolvedValueOnce(
        Response.json(
          gemini
            ? {
                candidates: [
                  {
                    content: {
                      parts: [{ inlineData: { mimeType: "image/jpeg", data } }],
                    },
                  },
                ],
              }
            : openai
              ? { data: [{ b64_json: data }] }
              : { images: [{ url: "https://ejemplo.invalid/lamina" }] },
        ),
      );
      if (!gemini && !openai) {
        const original = URL.createObjectURL;
        URL.createObjectURL = () => photo;
        mock.mockResolvedValueOnce(new Response(new Blob()));
        try {
          expect(await generate({ ...p, key: "prueba" }, input)).toHaveLength(
            9,
          );
        } finally {
          URL.createObjectURL = original;
        }
      } else
        expect(await generate({ ...p, key: "prueba" }, input)).toHaveLength(9);
      const [, options] = mock.mock.calls.find(
        ([, o]) => o?.method === "POST",
      )!;
      expect(
        new Headers(options?.headers).get(
          gemini ? "x-goog-api-key" : "Authorization",
        ),
      ).toBe(gemini ? "prueba" : openai ? "Bearer prueba" : "Key prueba");
      if (openai) {
        const form = options?.body as FormData;
        expect(form.get("prompt")).toBe(input.prompt);
        expect(form.get("quality")).toBe("medium");
      } else {
        expect(String(options?.body)).toContain(
          JSON.stringify(input.prompt).slice(1, -1),
        );
        if (!gemini) {
          const body = JSON.parse(String(options?.body));
          expect(body.image_urls).toEqual([photo]);
          expect(body.image_url).toBeUndefined();
          expect(body.aspect_ratio).toBe("1:1");
        }
      }
      mock.mockReset();
    },
  );
});

describe("Orden de proveedores y errores reales", () => {
  it("ofrece fal.ai con Nano Banana 3 primero y OpenAI de respaldo", () => {
    expect(defaults.map((p) => [p.name, p.model, p.usd])).toEqual([
      ["fal.ai", "google/nano-banana-3/edit", 0.065],
      ["OpenAI Images", "gpt-image-2.6-flare", 0.12],
      ["Google Gemini", "gemini-nano-banana-3", 0.065],
      ["Local", "Lápiz", 0],
    ]);
  });
  it("recupera las claves guardadas por nombre o por el orden anterior", () => {
    expect(restoreKeys(["g", "o", "f", ""]).map((p) => p.key)).toEqual([
      "f",
      "o",
      "g",
      "",
    ]);
    expect(
      restoreKeys({ "fal.ai": "f2", "Google Gemini": "g2" }).map((p) => p.key),
    ).toEqual(["f2", "", "g2", ""]);
    expect(restoreKeys(null).every((p) => p.key === "")).toBe(true);
  });
  it("pide una cuadrícula sin marcos sobre fondo blanco continuo", () => {
    const { prompt } = request("", categories[0]);
    for (const t of ["#FFFFFF", "CERO marcos", "líneas divisorias"])
      expect(prompt).toContain(t);
  });
  it.each(categories)(
    "pide un boceto humano y alcanzable con los nueve pasos de $name",
    (c) => {
      const { prompt } = request("", c);
      for (const t of [
        "boceto hecho a mano por un estudiante de dibujo",
        "rayado visible",
        "El último dibujo sigue siendo un boceto",
        "sin difuminado aerografiado ni acabado fotográfico",
        "idéntico encuadre, tamaño y posición",
        "Tema: " + c.name,
        "Pasos: " + c.steps.join(" "),
      ])
        expect(prompt).toContain(t);
      expect(prompt).not.toContain("dibujo sombreado terminado");
      expect(c.steps).toHaveLength(9);
      expect(c.steps.every((s) => s.endsWith("."))).toBe(true);
    },
  );
  it("envía image_url a Kontext y muestra el detalle del error sin la clave", async () => {
    const fal = {
      ...defaults[0],
      model: "fal-ai/flux-pro/kontext",
      key: "secreta",
    };
    const mock = vi.mocked(fetch);
    mock.mockResolvedValueOnce(
      Response.json(
        { detail: "modelo no disponible " + "x".repeat(300) },
        { status: 404 },
      ),
    );
    await expect(
      generate(fal, request("data:image/jpeg;base64,AA==", categories[0])),
    ).rejects.toThrow(/^Error 404: modelo no disponible x+…$/);
    const body = JSON.parse(String(mock.mock.calls[0][1]?.body));
    expect(body.image_url).toBe("data:image/jpeg;base64,AA==");
    expect(body.image_urls).toBeUndefined();
    mock.mockResolvedValueOnce(
      new Response("clave secreta rechazada", { status: 401 }),
    );
    await expect(
      generate(fal, request("data:image/jpeg;base64,AA==", categories[0])),
    ).rejects.toThrow("Error 401: clave [clave oculta] rechazada");
    mock.mockReset();
  });
});

describe("Progresión del dibujo", () => {
  it.each(categories)(
    "respeta los tres bloques y el encuadre de $name",
    (cat) => {
      const { prompt } = request("", cat);
      expect(prompt).toContain("cuadrícula invisible de 3 × 3");
      expect(prompt).toContain("Progresión acumulativa");
      expect(prompt).toContain("sin recentrar ni cambiar la escala");
      expect(prompt).toContain(
        "Fila central: rasgos y contornos a línea, sin sombra.",
      );
      expect(cat.steps.slice(0, 6).join(" ")).not.toMatch(
        /raya|sombra|oscurece/i,
      );
      expect(cat.steps[6]).toMatch(/raya/i);
    },
  );
  it("usa los bordes de la foto propia para las guías locales, sin imponer la plantilla del ejemplo", async () => {
    const image = createCanvas(200, 200);
    const ctx = image.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 200, 200);
    ctx.fillStyle = "black";
    ctx.fillRect(15, 35, 38, 120);
    const frames = await generate(
      defaults[3],
      request(image.toDataURL(), categories[2], true),
    );
    expect(new Set(frames).size).toBe(9);
    const sheet = createCanvas(720, 720).getContext("2d");
    for (const frame of frames.slice(0, 3)) {
      sheet.drawImage(await loadImage(frame), 0, 0);
      expect(sheet.getImageData(0, 0, 300, 720).data.some((v) => v < 240)).toBe(
        true,
      );
      expect(
        sheet.getImageData(360, 0, 360, 720).data.every((v) => v > 250),
      ).toBe(true);
    }
  });
});

describe("Estilos y temas de generación", () => {
  it("distingue las solicitudes con envío de las demos y el modo local", () => {
    const proxy = { url: "https://ejemplo.invalid", access: "" };
    for (const provider of defaults) {
      expect(sendsPhoto(provider, { url: "", access: "" })).toBe(false);
      expect(sendsPhoto(provider, proxy)).toBe(
        ["fal.ai", "OpenAI Images"].includes(provider.name),
      );
      expect(sendsPhoto({ ...provider, key: "prueba" }, proxy)).toBe(
        provider.name !== "Local",
      );
    }
  });
  it("las instrucciones de acuarela del visor y del prompt coinciden", () => {
    for (const c of categories) {
      const steps = stepsFor(c, "Acuarela");
      expect(steps).toHaveLength(9);
      expect(steps.slice(0, 6)).toEqual(c.steps.slice(0, 6));
      expect(steps[6]).toContain("agua");
      expect(request("", c, true, drawingStyles[5]).prompt).toContain(
        steps.join(" "),
      );
    }
  });
  it("usa lápiz limpio por defecto y ofrece seis estilos distintos", () => {
    const input = request("foto", categories[0]);
    expect(input.prompt).toContain("Lápiz limpio");
    expect(new Set(drawingStyles.map((style) => style.name)).size).toBe(6);
    expect(new Set(drawingStyles.map((style) => style.prompt)).size).toBe(6);
  });
  it.each(drawingStyles)(
    "aplica $name a las nueve celdas de cada categoría",
    (style) => {
      for (const c of categories) {
        const { prompt } = request("foto", c, true, style);
        expect(prompt).toContain("3 × 3");
        expect(prompt).toContain(style.name);
        expect(prompt).toContain(style.prompt);
        expect(prompt).not.toContain("undefined");
        expect(prompt.length).toBeLessThanOrEqual(6000);
        for (const other of drawingStyles)
          if (style !== other) expect(prompt).not.toContain(other.prompt);
      }
    },
  );
  it.each([
    ["anime", "ojos expresivos"],
    ["couple", "las dos personas"],
    ["car", "elipses de los neumáticos"],
    ["fruit", "frutas y verduras"],
  ])("describe las proporciones de %s en el prompt", (id, instruction) => {
    expect(request("", categoryFor(id)).prompt).toContain(instruction);
  });
});
