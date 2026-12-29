import type { GrayFrame } from "./detection";
import { blur, type Match } from "./features";
import { distance } from "./homography";
import { capturePatch, type Patch } from "./patches";

// Traslación del centro, en píxeles del analizador, y escala alrededor de él.
export type CameraShift = { x: number; y: number; scale: number };
const still: CameraShift = { x: 0, y: 0, scale: 1 };

// Una esquina por celda en la franja superior y los dos laterales. Elige
// zonas con contraste en dos direcciones (una recta sola es ambigua).
function borders(frame: GrayFrame) {
  const { width: w, height: h, data } = frame;
  const cells = new Map<number, { score: number; x: number; y: number }>();
  for (let y = 10; y < h * 0.72 && y < h - 10; y += 3) {
    for (let x = 10; x < w - 10; x += 3) {
      if (y > h * 0.34 && x > w * 0.22 && x < w * 0.78) continue;
      let xx = 0,
        yy = 0,
        xy = 0;
      for (let j = -6; j <= 6; j += 3)
        for (let i = -6; i <= 6; i += 3) {
          const k = (y + j) * w + x + i;
          const dx = data[k + 1] - data[k - 1],
            dy = data[k + w] - data[k - w];
          xx += dx * dx;
          yy += dy * dy;
          xy += dx * dy;
        }
      const score = (xx * yy - xy * xy) / (xx + yy + 1);
      const cell = Math.floor(y / 14) * w + Math.floor(x / 14);
      if (score > (cells.get(cell)?.score ?? 100))
        cells.set(cell, { score, x: x + 0.5, y: y + 0.5 });
    }
  }
  const patches: Patch[] = [];
  for (const p of [...cells.values()].sort((a, b) => b.score - a.score)) {
    if (patches.some((a) => distance(p, a.center) < 8)) continue;
    const patch = capturePatch(frame, p);
    if (patch.norm > 24) patches.push(patch);
    if (patches.length === 32) break;
  }
  return patches;
}

// Correlación normalizada en la rejilla entera de capturePatch. La búsqueda
// grande avanza de dos en dos, sin deformar 81 muestras en cada posición.
function match(
  frame: GrayFrame,
  patch: Patch,
  shift: CameraShift,
  range: number,
) {
  const { width: w, height: h, data } = frame;
  const { center, values, norm } = patch;
  const ox = Math.round(
    center.x - 0.5 + shift.x + (shift.scale - 1) * (center.x - w / 2),
  );
  const oy = Math.round(
    center.y - 0.5 + shift.y + (shift.scale - 1) * (center.y - h / 2),
  );
  function score(x: number, y: number) {
    if (x < 8 || y < 8 || x >= w - 8 || y >= h - 8) return -1;
    let sum = 0,
      square = 0,
      dot = 0,
      k = 0;
    for (let j = (y - 8) * w + x; j <= (y + 8) * w + x; j += 2 * w)
      for (let i = j - 8; i <= j + 8; i += 2) {
        const v = data[i];
        sum += v;
        square += v * v;
        dot += v * values[k++];
      }
    const variance = square - (sum * sum) / 81;
    return variance > 200 ? dot / (norm * Math.sqrt(variance)) : -1;
  }
  let best = -1,
    u = ox,
    v = oy;
  const search = (cx: number, cy: number, r: number, step: number) => {
    for (let y = cy - r; y <= cy + r; y += step)
      for (let x = cx - r; x <= cx + r; x += step) {
        const s = score(x, y);
        if (s > best) {
          best = s;
          u = x;
          v = y;
        }
      }
  };
  if (range > 4) {
    search(ox, oy, range, 2);
    search(u, v, 2, 1);
  } else search(ox, oy, range, 1);
  if (best < 0.76) return;
  const peak = (a: number, b: number) =>
    best > Math.max(a, b) ? (b - a) / (2 * (2 * best - a - b)) : 0;
  return {
    from: center,
    to: {
      x: u + 0.5 + peak(score(u - 1, v), score(u + 1, v)),
      y: v + 0.5 + peak(score(u, v - 1), score(u, v + 1)),
    },
  };
}

// Consenso de parejas separadas. Un objeto que se mueve por un solo lado
// no puede determinar la posición del dibujo. No extrapolamos una homografía.
function fit(pairs: Match[], frame: GrayFrame, minimum: number) {
  const { width, height } = frame;
  let best: Match[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const { from: a, to: b } = pairs[i];
    for (let j = i + 1; j < pairs.length; j++) {
      const { from: c, to: d } = pairs[j];
      if (Math.abs(a.x - c.x) < width * 0.36) continue;
      const scale = distance(b, d) / distance(a, c);
      if (Math.abs(scale - 1) > 0.08) continue;
      const x = b.x - scale * a.x,
        y = b.y - scale * a.y;
      const agrees = ({ from, to }: Match) =>
        (scale * from.x + x - to.x) ** 2 + (scale * from.y + y - to.y) ** 2 <
        1.1 ** 2;
      if (!agrees(pairs[j])) continue;
      let count = 0;
      for (const pair of pairs) if (agrees(pair)) count++;
      if (count > best.length) best = pairs.filter(agrees);
    }
  }
  if (best.length < Math.max(5, minimum)) return;
  let x = 0,
    y = 0,
    u = 0,
    v = 0;
  for (const { from, to } of best) {
    x += from.x;
    y += from.y;
    u += to.x;
    v += to.y;
  }
  x /= best.length;
  y /= best.length;
  u /= best.length;
  v /= best.length;
  let dot = 0,
    norm = 0;
  for (const { from, to } of best) {
    dot += (from.x - x) * (to.x - u) + (from.y - y) * (to.y - v);
    norm += (from.x - x) ** 2 + (from.y - y) ** 2;
  }
  const scale = dot / norm;
  const dx = u - x + (scale - 1) * (width / 2 - x);
  const dy = v - y + (scale - 1) * (height / 2 - y);
  if (
    Math.abs(scale - 1) <= 0.07 &&
    Math.hypot(dx, dy) < Math.max(width, height) * 0.08
  )
    return { x: dx, y: dy, scale };
}

export class CameraStabilizer {
  private patches?: Patch[];
  private shift = still;
  private misses = 0;
  update(input: GrayFrame): CameraShift {
    const frame = blur(input);
    if (!this.patches) {
      this.patches = borders(frame);
      return still;
    }
    const last = this.shift;
    const patches = this.patches;
    if (patches.length < 5) return last;
    const search = (center: CameraShift, range: number) => {
      const pairs: Match[] = [];
      for (const patch of patches) {
        const m = match(frame, patch, center, range);
        if (m) pairs.push(m);
      }
      return fit(pairs, frame, patches.length * (range > 4 ? 0.24 : 0.28));
    };
    // Siempre respecto al fotograma del bloqueo, sin sumar errores entre
    // fotogramas. Solo ampliamos la búsqueda si se pierde la pista local.
    let next = search(last, 3);
    if (!next && distance(last, still) > 3) next = search(still, 3);
    if (!next && this.misses++ % 4 === 0) {
      const coarse = search(still, 16);
      if (coarse) next = search(coarse, 3) ?? coarse;
    }
    if (!next) return last;
    this.misses = 0;
    const extent = Math.max(frame.width, frame.height);
    const delta = Math.max(
      distance(last, next),
      (Math.abs(next.scale - last.scale) * extent) / 2,
    );
    if (delta < 0.14) return last;
    const weight = delta > 4 ? 1 : 0.65;
    this.shift = {
      x: last.x + weight * (next.x - last.x),
      y: last.y + weight * (next.y - last.y),
      scale: last.scale + weight * (next.scale - last.scale),
    };
    return this.shift;
  }
}
