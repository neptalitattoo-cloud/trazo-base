import { describe, expect, it, vi } from "vitest";
import { findLenses, lensType, lockFocus, preferredLens } from "../src/lenses";
import { CameraStabilizer } from "../src/ar/cameraShift";
import { sample } from "../src/ar/features";
import type { GrayFrame } from "../src/ar/detection";

describe("Elección de cámara tras el permiso", () => {
  it.each([
    "Back Triple Camera",
    "Back Dual Wide Camera",
    "Back Dual Camera",
    "Cámara trasera doble",
    "Cámara triple trasera",
  ])("sale de %s salvo en 0,5x si falta la ultra gran angular", (label) => {
    const lenses = findLenses(
      [
        label,
        "Back Telephoto Camera",
        "Front Camera",
        "Cámara trasera ultra gran angular",
        "Cámara trasera",
      ].map((label, i) => ({ kind: "videoinput", label, deviceId: String(i) })),
    );
    const current = lensType(label);
    expect(current).toBe("virtual");
    expect(preferredLens(lenses, current, 1)).toBe("4");
    expect(preferredLens(lenses, current, 2)).toBe("4");
    expect(preferredLens(lenses, "main", 0.5)).toBe("3");
    expect(preferredLens(lenses, current, 0.5)).toBe("3");
    expect(preferredLens(lenses, "wide", 1)).toBe("4");
    expect(preferredLens({ ...lenses, wide: undefined }, "main", 0.5)).toBe(
      "0",
    );
    expect(preferredLens(lenses, "main", 2)).toBeUndefined();
    expect(preferredLens(lenses, lensType(""), 1)).toBeUndefined();
    expect(preferredLens(findLenses([]), current, 2)).toBeUndefined();
  });
});

describe("Bloqueo del enfoque", () => {
  function camera(modes: string[], distance?: number) {
    const settings = {
      focusMode: "continuous",
      focusDistance: distance,
      zoom: 2,
    };
    const applyConstraints = vi.fn(async ({ advanced }) => {
      Object.assign(settings, advanced[0]);
    });
    const track = {
      getSettings: () => ({ ...settings }),
      getCapabilities: () => ({
        focusMode: modes,
        focusDistance: { min: 0, max: 10 },
        zoom: { min: 1, max: 3 },
      }),
      applyConstraints,
    } as unknown as MediaStreamTrack;
    return { track, applyConstraints };
  }

  it("mantiene la distancia y el zoom, y devuelve el enfoque continuo al ajustar", async () => {
    const { track, applyConstraints } = camera(["manual", "continuous"], 3.2);
    const release = await lockFocus(track);
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ focusMode: "manual", focusDistance: 3.2, zoom: 2 }],
    });
    await release!();
    expect(applyConstraints).toHaveBeenLastCalledWith({
      advanced: [{ focusMode: "continuous", zoom: 2 }],
    });
  });
  it("usa un solo enfoque sin adivinar una distancia", async () => {
    const { track, applyConstraints } = camera([
      "single-shot",
      "manual",
      "continuous",
    ]);
    await lockFocus(track);
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ focusMode: "single-shot", zoom: 2 }],
    });
  });
  it("tolera capacidades ausentes y restricciones ignoradas o rechazadas", async () => {
    const { track, applyConstraints } = camera(["continuous"]);
    expect(await lockFocus(track)).toBeUndefined();
    expect(applyConstraints).not.toHaveBeenCalled();
    expect(await lockFocus({} as MediaStreamTrack)).toBeUndefined();
    const failing = camera(["manual"], 2);
    failing.applyConstraints
      .mockRejectedValueOnce(Error())
      .mockResolvedValueOnce(undefined);
    expect(await lockFocus(failing.track)).toBeUndefined();
    expect(await lockFocus(failing.track)).toBeUndefined();
  });
});

describe("Libre con el móvil apoyado", () => {
  // Mesa texturada y zona central blanca, sin imágenes externas.
  const width = 117,
    height = 208;
  const data = new Uint8Array(width * height);
  let seed = 629;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const desk = { width, height, data };
  function render(dx = 0, dy = 0, scale = 1, hand = 0): GrayFrame {
    const data = new Uint8Array(width * height);
    for (let i = 0; i < data.length; i++) {
      const x = i % width,
        y = Math.floor(i / width);
      const u = (x - width / 2 - dx) / scale + width / 2;
      const v = (y - height / 2 - dy) / scale + height / 2;
      const inside = u >= 0 && v >= 0 && u < width - 1 && v < height - 1;
      data[i] = inside ? sample(desk, u, v) : 80;
      if (u > 22 && u < 95 && v > 61 && v < 188) data[i] = 235;
      if (hand && x > hand && y > 79)
        data[i] = 110 + Math.sin((x + y) * 0.3) * 48;
    }
    return { width, height, data };
  }

  it("compensa el salto y la escala aunque entre la mano, sin acumular deriva", () => {
    const tracker = new CameraStabilizer();
    const start = render();
    tracker.update(start);
    for (let i = 0; i < 8; i++) {
      const shift = tracker.update(render(-1, 9.5, 0.965, 23 + i));
      expect(shift.x).toBeCloseTo(-1, 0);
      expect(shift.y).toBeCloseTo(9.5, 0);
      expect(Math.abs(shift.scale - 0.965)).toBeLessThan(0.01);
    }
    for (let i = 0; i < 5; i++) tracker.update(start);
    const back = tracker.update(start);
    expect(Math.abs(back.x) + Math.abs(back.y)).toBeLessThan(0.3);
    expect(back.scale).toBeCloseTo(1, 2);
  });
  it("suaviza una vibración y conserva la última pose sin referencias", () => {
    const tracker = new CameraStabilizer();
    tracker.update(render());
    for (let i = 0; i < 12; i++)
      expect(tracker.update(render(0, 0, 1, 18 + i))).toEqual({
        x: 0,
        y: 0,
        scale: 1,
      });
    const first = tracker.update(render(1, -1));
    expect(first.x).toBeGreaterThan(0);
    expect(first.x).toBeLessThan(1);
    for (let i = 0; i < 6; i++) tracker.update(render(1, -1));
    const last = tracker.update(render(1, -1));
    expect(last.x).toBeCloseTo(1, 0);
    expect(last.y).toBeCloseTo(-1, 0);
    for (let i = 0; i < 10; i++)
      expect(
        tracker.update({ ...desk, data: new Uint8Array(width * height) }),
      ).toBe(last);
  });
});
