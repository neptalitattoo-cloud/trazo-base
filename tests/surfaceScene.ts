import { type GrayFrame } from "../src/ar/detection";
import { computeHomography, project, type Quad } from "../src/ar/homography";
import type { SurfaceMode } from "../src/ar/surfaceTracker";

export const original: Quad = [
  { x: 68, y: 57 },
  { x: 212, y: 57 },
  { x: 212, y: 181 },
  { x: 68, y: 181 },
];

function random(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function scene(mode: SurfaceMode, seed = 83) {
  const rand = random(seed);
  // Textura de mesa y pequeñas imperfecciones estables, en el plano físico.
  const table = new Uint8ClampedArray(640 * 600);
  for (let i = 0; i < table.length; i++) {
    table[i] =
      (mode === "paper" ? 72 : 193) +
      9 * Math.sin((i % 640) * 0.6 + Math.sin(i / 5200)) +
      rand() * 15;
  }
  for (let n = 0; n < 3400; n++) {
    const x = Math.floor(rand() * 620) + 10,
      y = Math.floor(rand() * 580) + 10;
    const value = (mode === "paper" ? 22 : 133) + rand() * 105;
    const w = 1 + rand() * 5,
      h = 2 + rand() * 6;
    for (let i = 0; i < w; i++)
      for (let j = 0; j < h; j++) table[(y + j) * 640 + x + i] = value;
  }
  return (pose: Quad, strokes = 0, fingers = 0): GrayFrame => {
    const inverse = computeHomography(pose, original);
    const raw = new Float32Array(320 * 240);
    const data = new Uint8ClampedArray(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const u = i % 320,
        v = Math.floor(i / 320);
      const { x, y } = project(inverse, { x: u + 0.5, y: v + 0.5 });
      const a = x - 68,
        b = y - 57;
      let value =
        table[(Math.floor(y) + 180) * 640 + Math.floor(x) + 160] ?? 110;
      if (a >= 0 && a < 144 && b >= 0 && b < 124)
        value = mode === "paper" ? 231 : 213;
      if (mode === "marks") {
        const dx = Math.min(Math.abs(a), Math.abs(a - 144)),
          dy = Math.min(Math.abs(b), Math.abs(b - 124));
        if (Math.max(dx, dy) < 7 && Math.min(dx, dy) < 1.8) value = 18;
      }
      if (a > 13 && a < 132 && b > 12 && b < 112) {
        for (let j = 0; j < strokes; j++)
          if (Math.abs(b - 60 - 42 * Math.sin(a * 0.057 + j * 0.53)) < 1.2)
            value = 33 + (j % 5);
      }
      if (fingers && a > 105 && (b < 36 || (fingers === 2 && b > 86)))
        value = 125 + 18 * Math.cos(a * 0.05);
      raw[i] =
        value * (0.86 + (0.16 * u) / 320) +
        12 * Math.sin(v / 87 + strokes * 0.2);
    }
    for (let i = 0; i < data.length; i++) {
      const noise =
        Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      data[i] =
        0.6 * raw[i] +
        0.1 *
          ((raw[i - 1] ?? 0) +
            (raw[i + 1] ?? 0) +
            (raw[i + 320] ?? 0) +
            (raw[i - 320] ?? 0)) +
        noise * 3.2;
    }
    return { width: 320, height: 240, data: new Uint8Array(data.buffer) };
  };
}
