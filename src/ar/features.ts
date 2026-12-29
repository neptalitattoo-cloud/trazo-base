import type { GrayFrame } from "./detection";
import { cross, distance, type Point, type Quad } from "./homography";

export type Feature = Point & {
  bits: Uint32Array;
  scale: number;
  score: number;
};
export type Match = { from: Point; to: Point };

// Comparamos pares fijos en un disco. Al girar el patrón con el centroide de
// intensidad obtenemos un descriptor BRIEF orientado de 160 bits.
const pairs = (() => {
  let seed = 7523;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pattern = new Float32Array(160 * 4);
  for (let i = 0; i < pattern.length; i += 2) {
    const r = 9 * Math.sqrt(random()),
      a = 2 * Math.PI * random();
    pattern[i] = r * Math.cos(a);
    pattern[i + 1] = r * Math.sin(a);
  }
  return pattern;
})();

export function blur({ width, height, data }: GrayFrame): GrayFrame {
  const smooth = data.slice();
  for (let y = 1; y < height - 1; y++)
    for (let i = y * width + 1; i < (y + 1) * width - 1; i++) {
      smooth[i] =
        (4 * data[i] +
          2 * (data[i - 1] + data[i + 1] + data[i - width] + data[i + width]) +
          data[i - width - 1] +
          data[i - width + 1] +
          data[i + width - 1] +
          data[i + width + 1] +
          8) >>
        4;
    }
  return { width, height, data: smooth };
}

export function sample(frame: GrayFrame, x: number, y: number) {
  const i = (y | 0) * frame.width + (x | 0),
    dx = x - (x | 0),
    dy = y - (y | 0);
  const { data: d, width: w } = frame;
  return (
    (1 - dy) * (d[i] + dx * (d[i + 1] - d[i])) +
    dy * (d[i + w] + dx * (d[i + w + 1] - d[i + w]))
  );
}

function describe(f: GrayFrame, x: number, y: number) {
  let mx = 0,
    my = 0;
  for (let j = -8; j <= 8; j++)
    for (let i = -8; i <= 8; i++) {
      if (i * i + j * j > 64) continue;
      const value = f.data[(y + j) * f.width + x + i];
      mx += i * value;
      my += j * value;
    }
  const angle = Math.atan2(my, mx),
    c = Math.cos(angle),
    s = Math.sin(angle);
  const value = (i: number) =>
    sample(
      f,
      x + c * pairs[i] - s * pairs[i + 1],
      y + s * pairs[i] + c * pairs[i + 1],
    );
  const bits = new Uint32Array(5);
  for (let i = 0; i < 160; i++)
    if (value(4 * i) < value(4 * i + 2)) bits[i >> 5] |= 1 << (i & 31);
  return bits;
}

export function borderDistance(q: Quad, p: Point) {
  return Math.min(
    ...q.map((a, i) => {
      const b = q[(i + 1) % 4];
      return cross(a, b, p) / distance(a, b);
    }),
  );
}

// FAST-9 en una pirámide pequeña. Una respuesta por celda y un cupo por nivel
// limitan el tiempo de comparación incluso si se llena la hoja de trazos.
export function features(frame: GrayFrame, anchor?: Quad) {
  const result: Feature[] = [];
  for (const scale of [1, Math.SQRT2, 2]) {
    const w = Math.floor(frame.width / scale),
      h = Math.floor(frame.height / scale);
    if (w < 24 || h < 24) break;
    let f = frame;
    if (scale !== 1) {
      const data = new Uint8Array(w * h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          data[y * w + x] = sample(
            frame,
            (x + 0.5) * scale - 0.5,
            (y + 0.5) * scale - 0.5,
          );
      f = blur({ width: w, height: h, data });
    }
    const d = f.data,
      ring = [
        -3 * w,
        1 - 3 * w,
        2 - 2 * w,
        3 - w,
        3,
        3 + w,
        2 + 2 * w,
        1 + 3 * w,
        3 * w,
        3 * w - 1,
        2 * w - 2,
        w - 3,
        -3,
        -3 - w,
        -2 - 2 * w,
        -1 - 3 * w,
      ];
    const cells = new Map<number, Point & { score: number }>();
    for (let y = 10; y < h - 10; y++)
      for (let x = 10; x < w - 10; x++) {
        const i = y * w + x,
          v = d[i],
          t = 12;
        if (Math.abs(d[i - 3] - v) < t && Math.abs(d[i + 3] - v) < t) continue;
        if (Math.abs(d[i - 3 * w] - v) < t && Math.abs(d[i + 3 * w] - v) < t)
          continue;
        let run = 0,
          score = 0;
        for (let j = 0; j < 24; j++) {
          const diff = d[i + ring[j & 15]] - v;
          run =
            diff >= t
              ? Math.max(0, run) + 1
              : diff <= -t
                ? Math.min(0, run) - 1
                : 0;

          if (Math.abs(run) === 9) break;
        }
        if (Math.abs(run) < 9) continue;
        for (let j = 0; j < 16; j++) score += Math.abs(d[i + ring[j]] - v);
        const key = (y >> 3) * w + (x >> 3);
        if ((cells.get(key)?.score ?? 0) >= score) continue;
        if (
          anchor &&
          borderDistance(anchor, {
            x: (x + 0.5) * scale,
            y: (y + 0.5) * scale,
          }) > 8
        )
          continue;
        cells.set(key, { x, y, score });
      }
    const selected: Point[] = [];
    for (const p of [...cells.values()].sort((a, b) => b.score - a.score)) {
      if (selected.some((a) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 < 25))
        continue;
      selected.push(p);
      result.push({
        x: (p.x + 0.5) * scale,
        y: (p.y + 0.5) * scale,
        scale,
        score: p.score,
        bits: describe(f, p.x, p.y),
      });
      if (selected.length >= (anchor ? 100 : 160)) break;
    }
  }
  return result;
}

function hamming(a: Uint32Array, b: Uint32Array) {
  let count = 0;
  for (let i = 0; i < a.length; i++) {
    let n = a[i] ^ b[i];
    n -= (n >>> 1) & 0x55555555;
    n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
    count += (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }
  return count;
}

export function matchFeatures(
  reference: Feature[],
  current: Feature[],
): Match[] {
  const pairs = [];
  for (const from of reference) {
    let best = 161,
      second = 161,
      to: Feature | undefined;
    for (const p of current) {
      const diff = hamming(from.bits, p.bits);
      if (diff < best) {
        second = best;
        best = diff;
        to = p;
      } else if (diff < second) second = diff;
    }
    if (to && best < 45 && best < 0.82 * second) pairs.push({ from, to, best });
  }
  const matches: Match[] = [];
  for (const pair of pairs.sort((a, b) => a.best - b.best)) {
    if (
      !matches.some(
        (m) => distance(m.from, pair.from) < 5 || distance(m.to, pair.to) < 5,
      )
    )
      matches.push(pair);
  }
  return matches;
}
