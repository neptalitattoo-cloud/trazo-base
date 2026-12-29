import type { Point, Size } from "../crop";
export type { Point };
export type Quad = [Point, Point, Point, Point];
export type Homography = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);
export const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

export function rectangle(width: number, height: number): Quad {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

export function project(h: Homography, { x, y }: Point): Point {
  const w = h[6] * x + h[7] * y + h[8];
  return {
    x: (h[0] * x + h[1] * y + h[2]) / w,
    y: (h[3] * x + h[4] * y + h[5]) / w,
  };
}

function multiply(a: Homography, b: Homography): Homography {
  return a.map((_, i) => {
    const row = i - (i % 3),
      col = i % 3;
    return a[row] * b[col] + a[row + 1] * b[col + 3] + a[row + 2] * b[col + 6];
  }) as Homography;
}

// Normalización de Hartley: centro en el origen y distancia media √2.
function normalize(points: Point[]) {
  const n = points.length;
  const center = {
    x: points.reduce((s, p) => s + p.x / n, 0),
    y: points.reduce((s, p) => s + p.y / n, 0),
  };
  const s =
    (n * Math.SQRT2) / points.reduce((n, p) => n + distance(p, center), 0);
  const forward: Homography = [
    s,
    0,
    -s * center.x,
    0,
    s,
    -s * center.y,
    0,
    0,
    1,
  ];
  const inverse: Homography = [1 / s, 0, center.x, 0, 1 / s, center.y, 0, 0, 1];
  const scaled = points.map((p) => project(forward, p));
  if (
    n === 4 &&
    !scaled.every(
      (p, i) =>
        Math.abs(cross(p, scaled[(i + 1) % 4], scaled[(i + 2) % 4])) > 1e-8,
    )
  )
    throw new RangeError("Esquinas degeneradas");
  return { points: scaled, forward, inverse };
}

/** H en orden de filas. Las coordenadas de entrada y salida se expresan en píxeles. */
export function computeHomography(srcQuad: Quad, dstQuad: Quad): Homography {
  return fitHomography(srcQuad, dstQuad);
}

export function fitHomography(srcQuad: Point[], dstQuad: Point[]): Homography {
  if (srcQuad.length < 4 || srcQuad.length !== dstQuad.length)
    throw new RangeError("Faltan correspondencias");
  const src = normalize(srcQuad),
    dst = normalize(dstQuad);
  let rows = src.points.flatMap(({ x, y }, i) => {
    const { x: u, y: v } = dst.points[i];
    return [
      [x, y, 1, 0, 0, 0, -u * x, -u * y, u],
      [0, 0, 0, x, y, 1, -v * x, -v * y, v],
    ];
  });
  // Con más de cuatro pares, reajusta por mínimos cuadrados sobre todos
  // los puntos que superaron el umbral de reproyección de RANSAC.
  if (rows.length > 8) {
    const normal = Array.from({ length: 8 }, () => Array<number>(9).fill(0));
    for (const row of rows)
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 9; j++) normal[i][j] += row[i] * row[j];
    rows = normal;
  }
  // Gauss-Jordan con pivote parcial, fijando h33 = 1 en el sistema normalizado.
  for (let k = 0; k < 8; k++) {
    let pivot = k;
    for (let i = k + 1; i < 8; i++)
      if (Math.abs(rows[i][k]) > Math.abs(rows[pivot][k])) pivot = i;
    [rows[k], rows[pivot]] = [rows[pivot], rows[k]];
    const d = rows[k][k];
    if (Math.abs(d) < 1e-10) throw new RangeError("Homografía singular");
    for (let j = k; j <= 8; j++) rows[k][j] /= d;
    for (let i = 0; i < 8; i++) {
      if (i === k) continue;
      const factor = rows[i][k];
      for (let j = k; j <= 8; j++) rows[i][j] -= factor * rows[k][j];
    }
  }
  const h = [...rows.map((row) => row[8]), 1] as Homography;
  const result = multiply(dst.inverse, multiply(h, src.forward));
  const scale = Math.abs(result[8]) > 1e-12 ? result[8] : 1;
  return result.map((n) => n / scale) as Homography;
}

/** Plano CSS [0,width] × [0,height], origen 0 0. CSS enumera columnas, no filas. */
export function homographyToCssMatrix3d(
  h: Homography,
  width: number,
  height: number,
) {
  // w debe ser positivo en todo el plano para que el navegador no lo recorte.
  const [a, b, c, d, e, f, g, i, j] = h.map((n) => n / h[8]);
  if (
    !(width > 0 && height > 0) ||
    !h.every(Number.isFinite) ||
    !rectangle(width, height).every(({ x, y }) => g * x + i * y + j > 1e-8)
  )
    throw new RangeError("El plano cruza el horizonte");
  return (
    "matrix3d(" +
    [a, d, 0, g, b, e, 0, i, 0, 0, 1, 0, c, f, 0, j].join(",") +
    ")"
  );
}

/** El canvas contiene el vídeo completo, incluso los bordes que cover oculta.
 * Compensa por separado el redondeo de cada dimensión del canvas. */
export function coverMapping(
  frame: Size,
  video: Size,
  stage: Size,
  zoom: number,
) {
  const s =
    zoom * Math.max(stage.width / video.width, stage.height / video.height);
  const w = video.width * s,
    h = video.height * s;
  const left = (stage.width - w) / 2,
    top = (stage.height - h) / 2;
  return {
    toStage: ({ x, y }: Point) => ({
      x: left + (x * w) / frame.width,
      y: top + (y * h) / frame.height,
    }),
    toFrame: ({ x, y }: Point) => ({
      x: ((x - left) * frame.width) / w,
      y: ((y - top) * frame.height) / h,
    }),
  };
}
