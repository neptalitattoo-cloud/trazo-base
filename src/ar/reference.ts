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
  let weak = visible >= 6 && detail < visible * 0.45;
  if (ref.edges.length) {
    const edges = correspondences(frame, ref.edges, h, 1);
    if (edges.length < 9) return null;
    weak ||= edges.length < ref.edges.length * 0.65;
    quality += edges.length * 0.03;
  }
  if (ref.marked && corners < 2) return null;
  if (!ref.marked && detail < 4) return null;
  // Una pareja de marcas se puede alinear incluso con una mano encima.
  // Exige apoyo independiente para desplazar una proyección ya estable.
  const partial = ref.marked && corners < 4;
  weak ||= ref.marked && corners < 3 && detail < 5;
  return { q, corners, detail, weak, partial, quality: quality + detail * 0.6 };
}

function identify(
  ref: Reference,
  frame: GrayFrame,
  detected: Quad,
  last: Quad | null,
  remembered: Quad | null,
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
  if (!other || best.quality > other.quality + 0.45)
    return { ...best, ambiguous: false };

  // Sólo comparamos las orientaciones empatadas que superaron las mismas
  // pruebas de apariencia. Una detección geométrica por sí sola no basta.
  const prior = last ?? remembered;
  if (!prior) return null;
  const tied = options.filter((o) => best.quality - o.quality <= 0.45);
  const ranked = tied
    .map((option) => {
      const { q } = option;
      let alignment = 0,
        min = 1;
      q.forEach((p, i) => {
        const j = (i + 1) % 4,
          a = prior[i],
          b = prior[j];
        const cos =
          ((b.x - a.x) * (q[j].x - p.x) + (b.y - a.y) * (q[j].y - p.y)) /
          (distance(a, b) * distance(p, q[j]));
        alignment += cos;
        min = Math.min(min, cos);
      });
      return { ...option, alignment, min };
    })
    .sort((a, b) => b.alignment - a.alignment);
  const nearest = ranked[0];
  if (last && nearest.min > 0.88) return { ...nearest, ambiguous: true };
  if (
    !remembered ||
    ref.context.length ||
    ranked.some((o) => o.corners !== 4 || o.detail)
  )
    return null;
  return { ...nearest, ambiguous: true, fallback: true };
}

export function relocalize(
  ref: Reference,
  frame: GrayFrame,
  detected: Quad | null,
  last: Quad | null,
  remembered: Quad | null,
) {
  const match = detected && identify(ref, frame, detected, last, remembered);
  if (match && !("fallback" in match)) return match;
  // Antes de recurrir al recuerdo, intenta recuperar la pose con textura.
  const texture = fromTexture(ref, frame, last);
  return texture ? { ...texture, ambiguous: false } : match;
}

function fromTexture(ref: Reference, frame: GrayFrame, last: Quad | null) {
  if (last) {
    const h = computeHomography(ref.quad, last);
    const local = trackPatches(frame, ref.corners, last, last, 10);
    const check = local && evidence(ref, frame, local);
    if (check) return check;
    if (ref.context.length >= 6) {
      const pairs = correspondences(frame, ref.context, h, 8);
      const q = register(ref.quad, pairs, 2.5);
      const context = q && evidence(ref, frame, q);
      if (context) return context;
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
    if (check && (check.detail >= 4 || check.corners >= 3)) return check;
  }
  return null;
}
