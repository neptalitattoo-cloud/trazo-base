import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { categories, categoryFor, art } from "../src/catalog";
import { centered, exportCrop, transformCrop } from "../src/crop";

beforeAll(() => {
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
});
afterAll(() => vi.unstubAllGlobals());

describe("Catálogo", () => {
  it("ofrece los seis temas en orden y conserva las categorías antiguas al leer", () => {
    expect(categories.map((c) => c.name)).toEqual([
      "Rostros",
      "Partes del cuerpo",
      "Animales",
      "Paisajes",
      "Flores y plantas",
      "Objetos",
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
      for (const type of ["photo", "sketch"]) {
        const file = art(c, type).slice(import.meta.env.BASE_URL.length);
        const img = await loadImage("public/" + file);
        expect(Math.min(img.width, img.height)).toBeGreaterThan(800);
      }
    },
  );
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
