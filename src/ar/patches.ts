import { type GrayFrame, validQuad } from "./detection";
import {
  computeHomography,
  distance,
  project,
  type Point,
  type Quad,
} from "./homography";

const radius = 9;
type Template = { values: Float32Array; norm: number; step: number };
type Patch = { fine: Template; coarse: Template; offset: Point };

function template(
  frame: GrayFrame,
  x: number,
  y: number,
  step: number,
): Template {
  const values = new Float32Array((2 * Math.floor(radius / step) + 1) ** 2);
  let sum = 0,
    k = 0;
  const r = Math.floor(radius / step) * step;
  for (let j = -r; j <= r; j += step)
    for (let i = -r; i <= r; i += step) {
      const value = frame.data[(y + j) * frame.width + x + i];
      sum += value;
      values[k++] = value;
    }
  const mean = sum / k;
  let variance = 0;
  for (let i = 0; i < k; i++) {
    values[i] -= mean;
    variance += values[i] ** 2;
  }
  return { values, norm: Math.sqrt(variance), step };
}

export function capturePatches(frame: GrayFrame, quad: Quad) {
  return quad.map((p) => {
    const x = Math.max(
      radius,
      Math.min(frame.width - radius - 1, Math.floor(p.x)),
    );
    const y = Math.max(
      radius,
      Math.min(frame.height - radius - 1, Math.floor(p.y)),
    );
    return {
      fine: template(frame, x, y, 1),
      coarse: template(frame, x, y, 2),
      offset: { x: p.x - x, y: p.y - y },
    };
  });
}

// NCC de media cero: los cambios globales de brillo y exposición no desplazan la marca.
function correlate(
  frame: GrayFrame,
  t: Template,
  x: number,
  y: number,
  scale: number,
) {
  const { step, values, norm } = t;
  const r = Math.floor(radius / step) * step,
    margin = Math.round(r * scale);
  if (
    x < margin ||
    y < margin ||
    x + margin >= frame.width ||
    y + margin >= frame.height
  )
    return -1;
  let dot = 0,
    sum = 0,
    squares = 0,
    k = 0;
  for (let j = -r; j <= r; j += step) {
    const row = (y + Math.round(j * scale)) * frame.width + x;
    for (let i = -r; i <= r; i += step) {
      const v = frame.data[row + Math.round(i * scale)];
      sum += v;
      squares += v * v;
      dot += v * values[k++];
    }
  }
  const variance = squares - (sum * sum) / k;
  return variance > k * 16 ? dot / (norm * Math.sqrt(variance)) : -1;
}

export function hasTexture(patch: Patch) {
  return patch.fine.norm >= 5 * Math.sqrt(patch.fine.values.length);
}

function match(
  frame: GrayFrame,
  patch: Patch,
  predicted: Point,
  range: number,
) {
  if (!hasTexture(patch)) return null;
  let x = Math.round(predicted.x - patch.offset.x),
    y = Math.round(predicted.y - patch.offset.y);
  // Primera pasada a media resolución. Refina al píxel y prueba tres escalas
  // alrededor del máximo, siempre contra el parche original para evitar deriva.
  for (const t of [patch.coarse, patch.fine]) {
    const coarse = t === patch.coarse;
    const window = coarse ? range : 3;
    const startX = x,
      startY = y;
    let best = -1,
      displacement = Infinity;
    for (const scale of coarse ? [1] : [1, 0.83, 1.18]) {
      for (let j = -window; j <= window; j += t.step)
        for (let i = -window; i <= window; i += t.step) {
          const score = correlate(frame, t, startX + i, startY + j, scale);
          if (
            score > best + 1e-6 ||
            (Math.abs(score - best) < 1e-6 && i * i + j * j < displacement)
          ) {
            best = score;
            displacement = i * i + j * j;
            x = startX + i;
            y = startY + j;
          }
        }
    }
    if (!coarse && best < 0.7) return null;
  }
  return { x: x + patch.offset.x, y: y + patch.offset.y };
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

export function trackPatches(
  frame: GrayFrame,
  patches: Patch[],
  previous: Quad,
  predicted = previous,
  range = 14,
): Quad | null {
  const found: Point[] = [];
  for (let i = 0; i < 4; i++) {
    const p = match(frame, patches[i], predicted[i], range);
    if (!p) return null;
    found.push(p);
  }
  const q = found as Quad;
  return consistentMotion(previous, q) ? q : null;
}
