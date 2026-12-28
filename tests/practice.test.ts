import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { categoryFor } from "../src/catalog";
import { decode } from "../src/engine";
import { practiceFrames, previewAt } from "../src/practice";

// Solo se permite leer la lámina local. El módulo simulado no ofrece
// sketchSteps ni el motor de guías.
vi.mock("../src/engine", () => ({
  decode: vi.fn((url: string) =>
    loadImage("public/" + url.slice(import.meta.env.BASE_URL.length)),
  ),
}));

beforeAll(() => {
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("No se permite usar la red");
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());

describe("Plantillas de práctica", () => {
  it.each([
    { id: "portrait", sheet: "rostros", x: 0, y: 0, side: 342 },
    { id: "hand", sheet: "cuerpo", x: 0, y: 0, side: 342 },
    { id: "animal", sheet: "animales", x: 20, y: 34, side: 330 },
    { id: "landscape", sheet: "paisajes", x: 0, y: 0, side: 342 },
    { id: "botanical", sheet: "flores", x: 0, y: 10, side: 341 },
    { id: "skull", sheet: "objetos", x: 0, y: 0, side: 342 },
    { id: "anime", sheet: "anime", x: 0, y: 0, side: 342 },
    { id: "couple", sheet: "parejas", x: 0, y: 1, side: 1024 / 3 },
    { id: "car", sheet: "autos", x: 0, y: 0, side: 342 },
    { id: "fruit", sheet: "frutas", x: 0, y: 0, side: 342 },
  ])(
    "recorta los nueve pasos de la lámina de $sheet sin perder trazos ni usar sketchSteps",
    async ({ id, sheet, x, y, side }) => {
      const file = "art/sheet-" + sheet + ".webp";
      const frames = await practiceFrames(categoryFor(id));
      expect(decode).toHaveBeenCalledWith(import.meta.env.BASE_URL + file);
      expect(frames).toHaveLength(9);
      expect(new Set(frames).size).toBe(9);

      // Al recomponer las celdas, incluso las líneas más tenues deben
      // coincidir con la lámina, sin filtros, duplicados ni recortes.
      const original = createCanvas(1024, 1024).getContext("2d");
      original.drawImage(await loadImage("public/" + file), 0, 0);
      // Cada corte debe comenzar en el hueco de papel entre dos dibujos.
      for (const n of [1, 2]) {
        const row = original.getImageData(0, y + Math.floor(n * side), 1024, 1);
        const column = original.getImageData(
          x + Math.floor(n * side),
          0,
          1,
          1024,
        );
        expect(Math.min(...row.data)).toBeGreaterThan(240);
        // En Parejas los hombros se unen, con una costura gris clara en x=341 y 682.
        expect(Math.min(...column.data)).toBeGreaterThan(
          id === "couple" ? 200 : 240,
        );
      }
      const result = createCanvas(1024, 1024).getContext("2d");
      result.fillStyle = "white";
      result.fillRect(0, 0, 1024, 1024);
      for (const [i, frame] of frames.entries()) {
        const image = await loadImage(frame);
        expect(image.width).toBe(Math.ceil(side) + 8);
        expect(image.height).toBe(image.width);
        const left = x + Math.floor((i % 3) * side);
        const top = y + Math.floor(Math.floor(i / 3) * side);
        const size = Math.ceil(side);
        result.drawImage(image, 4, 4, size, size, left, top, size, size);
      }
      const pixels = (ctx: typeof original) =>
        Buffer.from(ctx.getImageData(0, 0, 1024, 1024).data);
      expect(pixels(result).equals(pixels(original))).toBe(true);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("comparte la carga en curso y la ya terminada y permite reintentar un fallo", async () => {
    vi.resetModules();
    const { practiceFrames } = await import("../src/practice");
    const cat = categoryFor("animal");
    const read = vi
      .mocked(decode)
      .mockClear()
      .mockRejectedValueOnce(Error("Lectura fallida"));
    await expect(practiceFrames(cat)).rejects.toThrow("Lectura fallida");
    const loaded = practiceFrames(cat);
    expect(practiceFrames(cat)).toBe(loaded);
    const frames = await loaded;
    expect(await practiceFrames(cat)).toBe(frames);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("avanza cada 900 ms, mantiene el último paso 2200 ms y vuelve al primero", () => {
    for (let i = 0; i < 8; i++) {
      expect(previewAt(900 * i)).toEqual({ step: i + 1, delay: 900 });
      expect(previewAt(900 * i + 899)).toEqual({ step: i + 1, delay: 1 });
    }
    expect(previewAt(7200)).toEqual({ step: 9, delay: 2200 });
    expect(previewAt(9399)).toEqual({ step: 9, delay: 1 });
    expect(previewAt(9400)).toEqual({ step: 1, delay: 900 });
  });
});
