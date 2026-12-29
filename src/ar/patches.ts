import { type GrayFrame, validQuad } from "./detection";
import { sample, type Match } from "./features";
import {
  computeHomography,
  distance,
  project,
  type Homography,
  type Point,
  type Quad,
} from "./homography";

export type Patch = { center: Point; values: Float32Array; norm: number };
const radius = 8;

export function capturePatch(frame: GrayFrame, center: Point): Patch {
  const values = new Float32Array(81);
  let sum = 0,
    k = 0;
  for (let y = -radius; y <= radius; y += 2)
    for (let x = -radius; x <= radius; x += 2) {
      const u = center.x + x - 0.5,
        v = center.y + y - 0.5;
      if (u < 0 || v < 0 || u >= frame.width - 1 || v >= frame.height - 1)
        return { center, values, norm: 0 };
      sum += values[k++] = sample(frame, u, v);
    }
  let norm = 0;
  for (let i = 0; i < k; i++) {
    values[i] -= sum / k;
    norm += values[i] ** 2;
  }
  return { center, values, norm: Math.sqrt(norm) };
}

export function capturePatches(frame: GrayFrame, quad: Quad) {
  return quad.map((p) => capturePatch(frame, p));
}

export function hasTexture(patch: Patch) {
  return patch.norm >= 6 * Math.sqrt(patch.values.length);
}

// Deforma cada muestra del parche original con la homografía propuesta.
// NCC elimina el nivel de luz local. La búsqueda sólo afina una hipótesis,
// no limita el desplazamiento de la detección global.
export function locate(
  frame: GrayFrame,
  patch: Patch,
  h: Homography,
  range: number,
) {
  if (!hasTexture(patch)) return null;
  const { center, values, norm } = patch;
  const predicted = project(h, center);
  const coords = new Float32Array(values.length * 2);
  let k = 0,
    minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let j = -radius; j <= radius; j += 2)
    for (let i = -radius; i <= radius; i += 2) {
      const w = h[6] * (center.x + i) + h[7] * (center.y + j) + h[8];
      const x =
        (h[0] * (center.x + i) + h[1] * (center.y + j) + h[2]) / w - 0.5;
      const y =
        (h[3] * (center.x + i) + h[4] * (center.y + j) + h[5]) / w - 0.5;
      coords[k++] = x;
      coords[k++] = y;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  let score = -1,
    dx = 0,
    dy = 0;
  for (let step = range > 4 ? 2 : 1; step >= 1; step--) {
    const r = step === 1 && range > 4 ? 2 : range,
      cx = dx,
      cy = dy;
    for (let j = cy - r; j <= cy + r; j += step) {
      if (minY + j < 0 || maxY + j >= frame.height - 1) continue;
      for (let i = cx - r; i <= cx + r; i += step) {
        if (minX + i < 0 || maxX + i >= frame.width - 1) continue;
        let sum = 0,
          squares = 0,
          dot = 0;
        for (let l = 0; l < values.length; l++) {
          const v = sample(frame, coords[2 * l] + i, coords[2 * l + 1] + j);
          sum += v;
          squares += v * v;
          dot += values[l] * v;
        }
        const variance = squares - (sum * sum) / values.length;
        if (variance < values.length * 16) continue;
        const ncc = dot / (Math.sqrt(variance) * norm);
        if (
          ncc > score + 1e-6 ||
          (Math.abs(ncc - score) < 1e-6 && i * i + j * j < dx * dx + dy * dy)
        ) {
          score = ncc;
          dx = i;
          dy = j;
        }
      }
    }
  }
  return {
    from: center,
    to: { x: predicted.x + dx, y: predicted.y + dy },
    score,
  };
}

export function correspondences(
  frame: GrayFrame,
  patches: Patch[],
  h: Homography,
  range: number,
) {
  const found: Match[] = [];
  for (const patch of patches) {
    const hit = locate(frame, patch, h, range);
    if (hit && hit.score > 0.72) found.push(hit);
  }
  return found;
}

// Cuatro correspondencias siempre interpolan exactamente: medir el error sólo
// en ellas no detectaría un falso positivo. Comprueba el movimiento proyectivo
// en puntos interiores contra la interpolación local de los desplazamientos.
export function consistentMotion(previous: Quad, next: Quad) {
  if (!validQuad(next, areaMinimum(previous))) return false;
  // Una única esquina que salta mientras las otras tres se mueven juntas
  // suele ser la punta del lápiz, incluso si el cuadrilátero aún es convexo.
  const shifts = next.map((p, i) => ({
    x: p.x - previous[i].x,
    y: p.y - previous[i].y,
  }));
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = shifts.filter((_, k) => k !== i);
    const spread = Math.max(distance(a, b), distance(a, c), distance(b, c));
    if (
      Math.min(
        distance(shifts[i], a),
        distance(shifts[i], b),
        distance(shifts[i], c),
      ) >
      6 + 2 * spread
    )
      return false;
  }
  const h = computeHomography(previous, next);
  const diagonal = Math.min(
    distance(previous[0], previous[2]),
    distance(previous[1], previous[3]),
  );
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const midpoint = (q: Quad) => ({
      x: (q[i].x + q[j].x) / 2,
      y: (q[i].y + q[j].y) / 2,
    });
    const ratio =
      distance(next[i], next[j]) / distance(previous[i], previous[j]);
    if (
      ratio < 0.72 ||
      ratio > 1.38 ||
      distance(project(h, midpoint(previous)), midpoint(next)) >
        Math.max(3, diagonal * 0.045)
    )
      return false;
  }
  return true;
}

function areaMinimum(q: Quad) {
  return distance(q[0], q[2]) * distance(q[1], q[3]) * 0.1;
}

// Si faltan esquinas, sólo se estima el movimiento local que realmente se
// puede observar: una semejanza respaldada por dos o tres marcas cercanas.
export function trackPatches(
  frame: GrayFrame,
  patches: Patch[],
  previous: Quad,
  predicted = previous,
  range = 14,
): Quad | null {
  const base = patches.map((p) => p.center) as Quad;
  const h = computeHomography(base, predicted);
  const found = correspondences(frame, patches, h, range);
  if (found.length === 4) {
    const q = found.map((m) => m.to) as Quad;
    return consistentMotion(previous, q) ? q : null;
  }
  if (found.length < 2) return null;
  const pairs = found.map((m) => ({ from: project(h, m.from), to: m.to }));
  const { from: a, to: b } = pairs[0];
  const { from: c, to: d } = pairs.reduce((best, p) =>
    distance(a, p.from) > distance(a, best.from) ? p : best,
  );
  const x = c.x - a.x,
    y = c.y - a.y,
    u = d.x - b.x,
    v = d.y - b.y;
  const cos = (u * x + v * y) / (x * x + y * y),
    sin = (v * x - u * y) / (x * x + y * y);
  if (Math.abs(cos - 1) > 0.075 || Math.abs(sin) > 0.09) return null;
  const transform = (p: Point) => ({
    x: b.x + cos * (p.x - a.x) - sin * (p.y - a.y),
    y: b.y + sin * (p.x - a.x) + cos * (p.y - a.y),
  });
  if (pairs.some((m) => distance(transform(m.from), m.to) > 2.5)) return null;
  const q = predicted.map(transform) as Quad;
  return consistentMotion(previous, q) ? q : null;
}
