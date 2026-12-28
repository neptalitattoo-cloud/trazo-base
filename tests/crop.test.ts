import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { categories, categoryFor, art, illustration } from "../src/catalog";
import {
  centered,
  exportCrop,
  transformCrop,
  transformReference,
} from "../src/crop";

beforeAll(() => {
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
});
afterAll(() => vi.unstubAllGlobals());

describe("Catálogo", () => {
  it("ofrece los diez temas en orden y conserva las categorías antiguas al leer", () => {
    expect(categories.map((c) => c.name)).toEqual([
      "Rostros",
      "Partes del cuerpo",
      "Animales",
      "Paisajes",
      "Flores y plantas",
      "Objetos",
      "Anime",
      "Parejas",
      "Autos",
      "Frutas y verduras",
    ]);
    expect(
      ["digital", "paper", "hand", "landscape", "botanical", "skull"].map(
        (id) => categoryFor(id).id,
      ),
    ).toEqual([
      "portrait",
      "portrait",
      "hand",
      "landscape",
      "botanical",
      "skull",
    ]);
  });
  it.each(categories)(
    "incluye foto e ilustración locales para $name",
    async (c) => {
      const sketch = illustration(c);
      if (!sketch) {
        expect(art(c)).toContain("ref-" + c.reference + ".webp");
        expect(illustration(c, Array(9).fill("paso 9"))).toBe("paso 9");
      }
      for (const url of sketch ? [art(c), sketch] : [art(c)]) {
        const file = url.slice(import.meta.env.BASE_URL.length);
        const img = await loadImage("public/" + file);
        expect(Math.min(img.width, img.height)).toBeGreaterThan(800);
      }
    },
  );
});

describe("Ajuste de la referencia sobre el dibujo", () => {
  it("permite reducir y ampliar sin cambiar los límites del encuadre", () => {
    expect(transformReference(centered, 0.2)).toEqual({
      x: 0,
      y: 0,
      zoom: 0.5,
    });
    expect(transformReference(centered, 4)).toEqual({ x: 0, y: 0, zoom: 2 });
    expect(transformReference(centered, 1)).toEqual(centered);
  });
  it("desplaza la misma distancia con cualquier zoom, incluso al reducir", () => {
    const delta = { x: 0.18, y: -0.07 };
    for (const zoom of [0.5, 1, 2]) {
      const start = transformReference(centered, zoom);
      expect(transformReference(start, zoom, centered, delta)).toEqual({
        ...delta,
        zoom,
      });
    }
  });
  it("sigue el punto entre los dedos al pellizcar y limita la escala antes de mover", () => {
    const photo = { x: 0.1, y: -0.1, zoom: 1.5 };
    const from = { x: 0.25, y: 0.05 };
    const to = { x: 0.2, y: 0.15 };
    const moved = transformReference(photo, 3, from, to);
    expect(moved.zoom).toBe(2);
    expect(moved.x).toBeCloseTo(0);
    expect(moved.y).toBeCloseTo(-0.05);
    const back = transformReference(moved, photo.zoom, to, from);
    expect(back.x).toBeCloseTo(photo.x);
    expect(back.y).toBeCloseTo(photo.y);
  });
  it("impide perder la foto fuera del marco en un arrastre largo", () => {
    const moved = transformReference(centered, 0.5, centered, { x: -8, y: 2 });
    expect(moved.x + moved.zoom / 2).toBeGreaterThan(-0.5);
    expect(moved.y - moved.zoom / 2).toBeLessThan(0.5);
  });
});

describe("Encuadre cuadrado", () => {
  it("mantiene el punto bajo los dedos al ampliar y mover a la vez", () => {
    const image = { width: 800, height: 800 };
    const crop = transformCrop(
      image,
      centered,
      2,
      { x: 0.1, y: 0 },
      { x: 0.3, y: -0.15 },
    );
    expect(crop.x).toBeCloseTo(0.1);
    expect(crop.y).toBeCloseTo(-0.15);
    expect(transformCrop(image, crop, 0.1)).toEqual(centered);
  });
  it.each([
    [800, 400],
    [400, 800],
    [501, 501],
  ])(
    "no deja márgenes al arrastrar al límite (%d × %d)",
    async (width, height) => {
      const image = createCanvas(width, height);
      image.getContext("2d").fillRect(0, 0, width, height);
      const ctx = createCanvas(900, 900).getContext("2d");
      for (const sign of [-1, 1]) {
        const crop = transformCrop(image, centered, 1.43, centered, {
          x: sign * 10,
          y: -sign * 10,
        });
        const result = await loadImage(
          exportCrop(image as unknown as HTMLCanvasElement, crop),
        );
        ctx.drawImage(result, 0, 0);
        for (const x of [0, 899])
          for (const y of [0, 899])
            expect(ctx.getImageData(x, y, 1, 1).data[0]).toBeLessThan(5);
      }
    },
  );
  it("exporta a JPEG 900 × 900 exactamente la región elegida, sin deformar la foto", async () => {
    const image = createCanvas(600, 300);
    const paint = image.getContext("2d");
    for (const [i, color] of ["red", "green", "blue", "black"].entries()) {
      paint.fillStyle = color;
      paint.fillRect(i * 150, 0, 150, 300);
    }
    const original = image as unknown as HTMLCanvasElement;
    const shifted = transformCrop(image, centered, 1, centered, {
      x: 0.25,
      y: 0.5,
    });
    const zoomed = transformCrop(image, shifted, 3);
    for (const [crop, left, right] of [
      [centered, [0, 128, 0], [0, 0, 255]],
      [shifted, [255, 0, 0], [0, 0, 255]],
      [zoomed, [0, 128, 0], [0, 128, 0]],
    ] as const) {
      const jpeg = exportCrop(original, crop);
      expect(jpeg).toMatch(/^data:image\/jpeg;base64,/);
      const img = await loadImage(jpeg);
      expect([img.width, img.height]).toEqual([900, 900]);
      const ctx = createCanvas(900, 900).getContext("2d");
      ctx.drawImage(img, 0, 0);
      for (const [x, rgb] of [
        [100, left],
        [800, right],
      ] as const) {
        const sample = ctx.getImageData(x, 450, 1, 1).data;
        rgb.forEach((v, i) => expect(Math.abs(sample[i] - v)).toBeLessThan(4));
      }
    }
  });
});
