import { describe, expect, it } from "vitest";
import {
  coverMapping,
  distance,
  rectangle,
  type Quad,
} from "../src/ar/homography";
import { planeAspect, tiltedPlane } from "../src/ar/projection";
import { phoneTilt } from "../src/inclination";

const frame = { width: 1080, height: 1920 };
const a4 = 210 / 297;
// Cámara estenopeica independiente de la homografía de producción. Primero
// inclinamos la hoja sobre X, después sobre Y y la desplazamos del centro.
function photograph(tilt: number, yaw: number, f: number) {
  const pitch = (tilt * Math.PI) / 180,
    turn = (yaw * Math.PI) / 180;
  return rectangle(210, 297).map((p) => {
    const x = p.x - 105,
      y = p.y - 148.5;
    const z = -y * Math.sin(pitch);
    const depth = 420 + z * Math.cos(turn) - x * Math.sin(turn);
    return {
      x: 540 + (f * (x * Math.cos(turn) + z * Math.sin(turn) + 10)) / depth,
      y: 960 + (f * (y * Math.cos(pitch) - 25)) / depth,
    };
  }) as Quad;
}

describe("Proporción física de una hoja A4", () => {
  it.each([30, 35, 40, 45])(
    "recupera A4 con %i° de inclinación y dos puntos de fuga",
    (tilt) => {
      const q = photograph(tilt, 12, 1180);
      const apparent =
        (distance(q[0], q[1]) + distance(q[3], q[2])) /
        (distance(q[1], q[2]) + distance(q[0], q[3]));
      expect(apparent).toBeGreaterThan(a4 * 1.1);
      expect(planeAspect(q, frame)).toBeCloseTo(a4, 5);
    },
  );
  it.each([0, 0.02, -0.3])(
    "estima la focal con lados casi paralelos (giro %i°)",
    (yaw) => {
      const q = photograph(40, yaw, 1500);
      expect(Math.abs(planeAspect(q, frame) / a4 - 1)).toBeLessThan(0.03);
    },
  );
  it("admite zoom óptico, giro vertical y límites para rectángulos extremos", () => {
    expect(planeAspect(photograph(-45, 0, 800), frame, 800)).toBeCloseTo(a4, 5);
    expect(planeAspect(rectangle(100, 100), frame)).toBeCloseTo(1);
    expect(planeAspect(rectangle(1000, 1), frame)).toBe(5);
    expect(planeAspect(rectangle(1, 1000), frame)).toBe(0.2);
  });
});

describe("Libre", () => {
  it.each([-45, 0, 35, 45])(
    "proyecta el plano y revierte los gestos a %i°",
    (degrees) => {
      const plane = tiltedPlane(frame, degrees, 1500);
      const m = plane.style.transform.slice(9, -1).split(",").map(Number);
      const corners = rectangle(frame.width, frame.height).map(({ x, y }) => {
        const w = m[3] * x + m[7] * y + m[15];
        const pixel = {
          x: (m[0] * x + m[4] * y + m[12]) / w,
          y: (m[1] * x + m[5] * y + m[13]) / w,
        };
        const recovered = plane.toPlane({
          x: pixel.x / 1080 - 0.5,
          y: pixel.y / 1920 - 0.5,
        });
        expect(recovered.x).toBeCloseTo(x / 1080 - 0.5, 6);
        expect(recovered.y).toBeCloseTo(y / 1920 - 0.5, 6);
        return pixel;
      }) as Quad;
      const delta = (960 * Math.sin((degrees * Math.PI) / 180)) / 1500;
      expect(distance(corners[0], corners[1])).toBeCloseTo(1080 / (1 + delta));
      expect(distance(corners[2], corners[3])).toBeCloseTo(1080 / (1 - delta));
      expect(planeAspect(corners, frame, 1500)).toBeCloseTo(1080 / 1920);
      expect(plane.toPlane({ x: 0, y: 0 }).x).toBeCloseTo(0);
      expect(plane.toPlane({ x: 0, y: 0 }).y).toBeCloseTo(0);
    },
  );
  it("lee la orientación vertical u horizontal y respeta los límites", () => {
    expect(phoneTilt(32, 1, 0)).toBe(32);
    expect(phoneTilt(70, 2, 180)).toBe(-45);
    expect(phoneTilt(1, -35, 90)).toBe(35);
    expect(phoneTilt(1, 35, -90)).toBe(35);
  });
});

it.each([
  [1080, 1920],
  [1920, 1080],
])(
  "cover mantiene la misma escala en ambos ejes con vídeo %i × %i",
  (width, height) => {
    const sample = {
      width: Math.round(width / 4.6),
      height: Math.round(height / 4.6),
    };
    for (const stage of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      const { toStage, toFrame } = coverMapping(
        sample,
        { width, height },
        stage,
        2,
      );
      const origin = toStage({ x: 0, y: 0 });
      const far = toStage({ x: sample.width, y: sample.height });
      expect((far.x - origin.x) / width).toBeCloseTo(
        (far.y - origin.y) / height,
        7,
      );
      expect(
        toFrame({ x: stage.width / 2, y: stage.height / 2 }).x,
      ).toBeCloseTo(sample.width / 2);
      expect(toFrame(far).y).toBeCloseTo(sample.height);
    }
  },
);
