import { type GrayFrame } from "./detection";
import { borderDistance, features, matchFeatures } from "./features";
import { computeHomography, distance, project, type Quad } from "./homography";
import {
  capturePatch,
  capturePatches,
  correspondences,
  hasTexture,
  locate,
  trackPatches,
  type Patch,
} from "./patches";
import { plausible, register } from "./registration";

export const movement = (a: Quad, b: Quad) =>
  Math.max(...a.map((p, i) => distance(p, b[i])));

export function captureReference(
  frame: GrayFrame,
  points: Quad,
  paper: boolean,
) {
  // Sin referencias compartidas con la vista ni con el búfer de la cámara.
  const quad = points.map(({ x, y }) => ({ x, y })) as Quad;
  const corners = capturePatches(frame, quad);
  const keys = features(frame, quad);
  const context: Patch[] = [];
  for (const key of keys) {
    if (
      quad.some((p) => distance(key, p) < 14) ||
      context.some((p) => distance(key, p.center) < 13)
    )
      continue;
    if (paper && borderDistance(quad, key) > -8) continue;
    const patch = capturePatch(frame, key);
    if (hasTexture(patch)) context.push(patch);
    if (context.length >= 64) break;
  }
  const edges: Patch[] = [];
  if (paper)
    quad.forEach((a, i) => {
      const b = quad[(i + 1) % 4];
      for (let j = 1; j <= 5; j++) {
        const t = j / 6;
        edges.push(
          capturePatch(frame, {
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
          }),
        );
      }
    });
  const marked = corners.filter(hasTexture).length >= 3;
  const textured = marked || context.length >= 6;
  return { quad, corners, keys, context, edges, textured, marked } as const;
}
type Reference = ReturnType<typeof captureReference>;

// Verifica apariencia en muestras independientes de las cuatro que definen H.
// Las líneas de lápiz del centro no participan en la decisión.
function evidence(ref: Reference, frame: GrayFrame, q: Quad) {
  if (!plausible(ref.quad, q)) return null;
  const h = computeHomography(ref.quad, q);
  let corners = 0,
    quality = 0,
    detail = 0,
    visible = 0;
  for (const patch of ref.corners) {
    const score = locate(frame, patch, h, 2)?.score ?? -1;
    if (score > 0.66) {
      corners++;
      quality += score;
    }
  }
  for (const patch of ref.context) {
    const p = project(h, patch.center);
    if (p.x < 5 || p.y < 5 || p.x > frame.width - 5 || p.y > frame.height - 5)
      continue;
    visible++;
    const score = locate(frame, patch, h, 1)?.score ?? -1;
    if (score > 0.68) detail++;
  }
  if (visible >= 5 && detail < Math.max(2, visible * 0.2)) return null;
  if (ref.edges.length) {
    const edges = correspondences(frame, ref.edges, h, 1);
    if (edges.length < 9) return null;
    quality += edges.length * 0.03;
  }
  if (ref.marked && corners < 2) return null;
  if (!ref.marked && detail < 4) return null;
  return { q, corners, detail, quality: quality + detail * 0.6 };
}

function identify(
  ref: Reference,
  frame: GrayFrame,
  detected: Quad,
  last: Quad | null,
) {
  const options = [];
  for (let turn = 0; turn < 4; turn++) {
    const q = detected.map((_, i) => detected[(i + turn) % 4]) as Quad;
    const option = evidence(ref, frame, q);
    if (
      option &&
      (option.corners === 4 || (option.corners === 3 && option.detail >= 4))
    )
      options.push(option);
  }
  options.sort((a, b) => b.quality - a.quality);
  if (!options.length) return null;
  const [best, other] = options;
  if (!other || best.quality > other.quality + 0.45) return best.q;

  // Con marcas simétricas la continuidad sólo sirve mientras haya seguimiento.
  // Tras una pérdida real no inventamos una orientación por proximidad.
  if (!last) return null;
  const near = options.filter(({ q }) =>
    q.every((p, i) => {
      const j = (i + 1) % 4,
        a = last[i],
        b = last[j];
      const cos =
        ((b.x - a.x) * (q[j].x - p.x) + (b.y - a.y) * (q[j].y - p.y)) /
        (distance(a, b) * distance(p, q[j]));
      return cos > 0.88;
    }),
  );
  return near.length === 1 ? near[0].q : null;
}

export function relocalize(
  ref: Reference,
  frame: GrayFrame,
  detected: Quad | null,
  last: Quad | null,
) {
  if (detected) {
    const pose = identify(ref, frame, detected, last);
    if (pose) return pose;
  }
  if (last) {
    const h = computeHomography(ref.quad, last);
    const local = trackPatches(frame, ref.corners, last, last, 10);
    if (local && evidence(ref, frame, local)) return local;
    if (ref.context.length >= 6) {
      const pairs = correspondences(frame, ref.context, h, 8);
      const q = register(ref.quad, pairs, 2.5);
      if (q && evidence(ref, frame, q)) return q;
    }
  }
  if (ref.keys.length < 6) return null;
  const matches = matchFeatures(ref.keys, features(frame));
  const coarse = register(ref.quad, matches, 4);
  if (!coarse) return null;
  const h = computeHomography(ref.quad, coarse);
  const fine = register(
    ref.quad,
    correspondences(frame, [...ref.corners, ...ref.context], h, 4),
    2.5,
  );
  for (const q of [fine, coarse]) {
    if (!q) continue;
    const check = evidence(ref, frame, q);
    if (check && (check.detail >= 4 || check.corners >= 3)) return q;
  }
  return null;
}
