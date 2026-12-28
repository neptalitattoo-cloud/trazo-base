import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCanvas, Image, loadImage } from "@napi-rs/canvas";
import { art, categories } from "../src/catalog";
import * as engine from "../src/engine";
import { practiceFrames, previewAt } from "../src/practice";

beforeAll(() => {
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
  vi.stubGlobal("Image", Image);
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw Error("No se permite usar la red");
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());

describe("Plantillas de práctica", () => {
  it.each(categories)(
    "muestra nueve pasos distintos y visibles para $name sin usar la red",
    async (cat) => {
      const file =
        "public/" + art(cat, "sketch").slice(import.meta.env.BASE_URL.length);
      const frames = await engine.sketchSteps(file, cat);
      expect(frames).toHaveLength(9);
      expect(frames[8]).toBe(file);
      const ctx = createCanvas(140, 140).getContext("2d");
      let previous: Uint8ClampedArray = new Uint8ClampedArray(
        140 * 140 * 4,
      ).fill(255);
      for (const [i, frame] of frames.entries()) {
        ctx.drawImage(await loadImage(frame), 0, 0, 140, 140);
        const data = ctx.getImageData(0, 0, 140, 140).data;
        let changed = 0;
        for (let j = 0; j < data.length; j += 4) {
          if (Math.abs(data[j] - previous[j]) > 12) changed++;
        }
        expect(changed, "Paso " + (i + 1)).toBeGreaterThan(45);
        previous = data;
      }
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("comparte la carga en curso y la ya terminada y permite reintentar un fallo", async () => {
    const cat = categories[0];
    const frames = Array(9).fill("dibujo");
    const render = vi
      .spyOn(engine, "sketchSteps")
      .mockRejectedValueOnce(Error("Lectura fallida"))
      .mockResolvedValueOnce(frames);
    try {
      await expect(practiceFrames(cat)).rejects.toThrow("Lectura fallida");
      const loaded = practiceFrames(cat);
      expect(practiceFrames(cat)).toBe(loaded);
      expect(await loaded).toBe(frames);
      expect(await practiceFrames(cat)).toBe(frames);
      expect(render).toHaveBeenCalledTimes(2);
    } finally {
      render.mockRestore();
    }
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
