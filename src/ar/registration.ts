import { area, validQuad } from "./detection";
import type { Match } from "./features";
import {
  computeHomography,
  cross,
  distance,
  fitHomography,
  project,
  type Homography,
  type Quad,
} from "./homography";

// Acota el escorzo y excluye reflexiones, horizontes y extrapolaciones extremas.
export function plausible(base: Quad, q: Quad) {
  if (
    !validQuad(q, Math.max(300, area(base) * 0.13)) ||
    area(q) > area(base) * 6
  )
    return false;
  const ratios = q.map(
    (p, i) =>
      distance(p, q[(i + 1) % 4]) / distance(base[i], base[(i + 1) % 4]),
  );
  return Math.max(...ratios) < 2.1 * Math.min(...ratios);
}

function spread(matches: Match[], base: Quad) {
  // Un grupo compacto (p. ej., una sola cruz) no determina el plano completo.
  let a = matches[0].from,
    b = a;
  for (const { from: p } of matches) if (distance(a, p) > distance(a, b)) b = p;
  for (const { from: p } of matches) if (distance(b, p) > distance(a, b)) a = p;
  let min = 0,
    max = 0;
  for (const { from: p } of matches) {
    const c = cross(a, b, p);
    min = Math.min(min, c);
    max = Math.max(max, c);
  }
  return max - min > area(base) * 0.36;
}

export function register(
  base: Quad,
  pairs: Match[],
  tolerance = 3,
): Quad | null {
  const count = pairs.length;
  if (count < 6) return null;
  let seed = 127;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let best: Match[] = [];
  let limit = 180;
  for (let trial = 0; trial < limit; trial++) {
    // Los mejores descriptores aparecen primero. Amplía la muestra si fallan.
    const pool = Math.min(count, 10 + trial);
    const sample: Match[] = [];
    while (sample.length < 4) {
      const pair = pairs[Math.floor(random() * pool)];
      if (!sample.includes(pair)) sample.push(pair);
    }
    let h: Homography;
    try {
      h = computeHomography(
        sample.map((m) => m.from) as Quad,
        sample.map((m) => m.to) as Quad,
      );
    } catch {
      continue;
    }
    const inliers = pairs.filter(
      (m) => distance(project(h, m.from), m.to) < tolerance,
    );
    if (
      inliers.length <= best.length ||
      inliers.length < 6 ||
      !spread(inliers, base)
    )
      continue;
    if (!plausible(base, base.map((p) => project(h, p)) as Quad)) continue;
    best = inliers;
    const miss = 1 - (best.length / count) ** 4;
    limit = Math.min(
      limit,
      Math.max(8, Math.ceil(Math.log(0.005) / Math.log(miss))),
    );
  }
  if (best.length < Math.max(6, count * 0.24)) return null;
  try {
    let q: Quad = base;
    for (let i = 0; i < 2; i++) {
      const h = fitHomography(
        best.map((m) => m.from),
        best.map((m) => m.to),
      );
      q = base.map((p) => project(h, p)) as Quad;
      best = pairs.filter(
        (m) => distance(project(h, m.from), m.to) < tolerance,
      );
      if (best.length < 6 || !spread(best, base) || !plausible(base, q))
        return null;
    }
    return q;
  } catch {
    return null;
  }
}
