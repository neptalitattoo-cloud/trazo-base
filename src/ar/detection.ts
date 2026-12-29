import { cross, distance, type Point, type Quad } from "./homography";

export type GrayFrame = { width: number; height: number; data: Uint8Array };

export function grayscale({ width, height, data }: ImageData): GrayFrame {
  const gray = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4)
    gray[i] = (77 * data[j] + 150 * data[j + 1] + 29 * data[j + 2]) >> 8;
  return { width, height, data: gray };
}

export function orderCorners(points: Point[]): Quad {
  const x = points.reduce((s, p) => s + p.x, 0) / 4,
    y = points.reduce((s, p) => s + p.y, 0) / 4;
  const ring = [...points].sort(
    (a, b) => Math.atan2(a.y - y, a.x - x) - Math.atan2(b.y - y, b.x - x),
  );
  const first = ring.reduce(
    (i, p, k) => (p.x + p.y < ring[i].x + ring[i].y ? k : i),
    0,
  );
  return ring.map((_, i) => ring[(i + first) % 4]) as Quad;
}

export function area(q: Point[]) {
  return (
    q.reduce((a, p, i) => {
      const next = q[(i + 1) % q.length];
      return a + p.x * next.y - p.y * next.x;
    }, 0) / 2
  );
}

export function validQuad(q: Quad, minArea: number) {
  const edges = q.map((p, i) => distance(p, q[(i + 1) % 4]));
  return (
    area(q) >= minArea &&
    Math.min(...edges) >= Math.max(10, Math.max(...edges) * 0.14) &&
    q.every((p, i) => {
      const j = (i + 1) % 4;
      return cross(p, q[j], q[(j + 1) % 4]) > edges[i] * edges[j] * 0.32;
    })
  );
}

// Separa dos clases con Otsu. El punto medio de sus medias evita elegir el
// último tono del fondo como umbral en escenas de muy alto contraste.
function threshold(data: Uint8Array) {
  const histogram = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < data.length; i++) {
    histogram[data[i]]++;
    total += data[i];
  }
  let n = 0,
    sum = 0,
    best = 0,
    cut = 0,
    contrast = 0;
  for (let t = 0; t < 255; t++) {
    n += histogram[t];
    sum += histogram[t] * t;
    if (!n || n === data.length) continue;
    const dark = sum / n,
      light = (total - sum) / (data.length - n);
    const score = n * (data.length - n) * (light - dark) ** 2;
    if (score > best) {
      best = score;
      contrast = light - dark;
      cut = (light + dark) / 2;
    }
  }
  return contrast >= 32 ? cut : null;
}

type Region = {
  pixels: Int32Array;
  left: number;
  right: number;
  top: number;
  bottom: number;
};

// Cola y máscara compartidas por todos los componentes de un fotograma.
function regions(
  frame: GrayFrame,
  cut: number,
  light: boolean,
  minSize: number,
  visit: (r: Region) => void,
) {
  const { width: w, data } = frame;
  const mask = new Uint8Array(data.length),
    queue = new Int32Array(data.length);
  for (let i = 0; i < data.length; i++)
    mask[i] = Number(data[i] >= cut === light);
  let count = 0;
  function add(i: number) {
    if (mask[i]) {
      mask[i] = 0;
      queue[count++] = i;
    }
  }
  for (let i = 0; i < data.length; i++) {
    if (!mask[i]) continue;
    count = 0;
    add(i);
    let left = w,
      right = 0,
      top = frame.height,
      bottom = 0;
    for (let j = 0; j < count; j++) {
      const k = queue[j],
        x = k % w,
        y = (k / w) | 0;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x > 0) add(k - 1);
      if (x < w - 1) add(k + 1);
      add(k - w);
      add(k + w);
    }
    if (count >= minSize)
      visit({ pixels: queue.subarray(0, count), left, right, top, bottom });
  }
}

// Los extremos por columna bastan para reconstruir la envolvente convexa.
function hull(pixels: Int32Array, width: number) {
  const low = new Int32Array(width).fill(-1),
    high = new Int32Array(width).fill(-1);
  for (const i of pixels) {
    const x = i % width,
      y = (i / width) | 0;
    if (low[x] === -1 || y < low[x]) low[x] = y;
    if (y > high[x]) high[x] = y;
  }
  function chain(ys: Int32Array, reverse: boolean) {
    const result: Point[] = [];
    for (let i = 0; i < width; i++) {
      const x = reverse ? width - 1 - i : i;
      if (ys[x] < 0) continue;
      const p = { x: x + 0.5, y: ys[x] + 0.5 };
      while (
        result.length >= 2 &&
        cross(result[result.length - 2], result[result.length - 1], p) <= 0
      )
        result.pop();
      result.push(p);
    }
    return result;
  }
  return [...chain(low, false), ...chain(high, true)];
}

function fitPaper(
  contour: Point[],
  width: number,
  height: number,
): Quad | null {
  // Cuadrilátero inscrito de mayor área. Para cada diagonal basta buscar
  // el triángulo más alto a cada lado. Evita perder las puntas al redondear.
  const n = contour.length;
  let points: Point[] = [];
  let best = 0;
  for (let i = 0; i < n - 2; i++)
    for (let j = i + 2; j < n; j++) {
      const a = contour[i],
        b = contour[j];
      let left = i,
        right = i,
        min = 0,
        max = 0;
      for (let k = 0; k < n; k++) {
        const d = cross(a, b, contour[k]);
        if (d < min) {
          min = d;
          left = k;
        }
        if (d > max) {
          max = d;
          right = k;
        }
      }
      if (min < 0 && max > 0 && max - min > best) {
        best = max - min;
        points = [a, contour[left], b, contour[right]];
      }
    }
  if (points.length !== 4) return null;
  const q = orderCorners(points);
  if (!validQuad(q, width * height * 0.06) || area(q) < area(contour) * 0.955)
    return null;
  // Una esquina tapada puede parecer un cuadrilátero más pequeño. Rechaza
  // cualquier tramo de contorno que sobresalga claramente de los cuatro lados.
  for (let i = 0; i < 4; i++) {
    const a = q[i],
      b = q[(i + 1) % 4],
      length = distance(a, b);
    if (
      contour.some(
        (p) => cross(a, b, p) < -length * Math.max(2.5, length * 0.025),
      )
    )
      return null;
  }
  return q;
}

export function detectWhitePaper(frame: GrayFrame) {
  const { width, height, data } = frame;
  const cut = threshold(data);
  if (cut === null) return null;
  let best: Quad | null = null,
    size = 0;
  regions(frame, Math.max(120, cut), true, data.length * 0.045, (r) => {
    if (
      r.pixels.length <= size ||
      !r.left ||
      !r.top ||
      r.right === width - 1 ||
      r.bottom === height - 1
    )
      return;
    const q = fitPaper(hull(r.pixels, width), width, height);
    if (q && r.pixels.length > area(q) * 0.4) {
      best = q;
      size = r.pixels.length;
    }
  });
  return best as Quad | null;
}

type Mark = Point & { size: number; contrast: number };

// Contraste local en lugar de un umbral de toda la escena. El papel y la
// mesa pueden ocupar casi todo el histograma y ocultar las cruces pequeñas.
function localContrast({ width: w, height: h, data }: GrayFrame) {
  const sums = new Int32Array((w + 1) * (h + 1)),
    stride = w + 1;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = 0; x < w; x++) {
      sum += data[y * w + x];
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + sum;
    }
  }
  const pixels = new Uint8Array(data.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - 10),
        b = Math.min(w, x + 11),
        c = Math.max(0, y - 10),
        d = Math.min(h, y + 11);
      const mean =
        (sums[d * stride + b] -
          sums[c * stride + b] -
          sums[d * stride + a] +
          sums[c * stride + a]) /
        ((b - a) * (d - c));
      const diff = data[y * w + x] - mean;
      pixels[y * w + x] = diff > 40 ? 2 : diff < -40 ? 0 : 1;
    }
  return { width: w, height: h, data: pixels };
}

export function detectMarks(frame: GrayFrame): Quad | null {
  const { width: w, height: h, data } = frame;
  const mask = localContrast(frame);
  let best: Quad | null = null,
    score = 0,
    alternative = 0;
  // Cruces o puntos oscuros sobre papel, o claros sobre una superficie oscura.
  for (const light of [false, true]) {
    const marks: Mark[] = [];
    regions(
      mask,
      light ? 2 : 1,
      light,
      8,
      ({ pixels, left, right, top, bottom }) => {
        const dx = right - left + 1,
          dy = bottom - top + 1,
          size = Math.max(dx, dy);
        if (
          size < 4 ||
          size > Math.min(w, h) * 0.12 ||
          Math.min(dx, dy) < size * 0.62 ||
          pixels.length < dx * dy * 0.14 ||
          left < 3 ||
          top < 3 ||
          right > w - 4 ||
          bottom > h - 4
        )
          return;
        const x = (left + right + 1) / 2,
          y = (top + bottom + 1) / 2;
        if (mask.data[Math.floor(y) * w + Math.floor(x)] !== (light ? 2 : 0))
          return;
        // Una cruz o un punto conservan su silueta al girar media vuelta.
        // Evita adquirir cuatro trozos de letras, vetas o trazos arbitrarios.
        let overlap = 0;
        const opposite = (top + bottom) * w + left + right;
        for (const i of pixels)
          if (mask.data[opposite - i] === mask.data[i]) overlap++;
        if (overlap < pixels.length * 0.72) return;
        const mean =
          pixels.reduce((sum, i) => sum + data[i], 0) / pixels.length;
        let surround = 0;
        for (const yy of [top - 2, bottom + 2])
          for (const xx of [left - 2, right + 2])
            surround += data[yy * w + xx] / 4;
        const contrast = light ? mean - surround : surround - mean;
        if (contrast < 55) return;
        // Hace falta un margen de fondo alrededor de cada marca. Un trazo
        // rodeado por otros similares suele pertenecer al dibujo.
        let clear = 0;
        for (let j = 0; j < 20; j++) {
          const angle = (Math.PI * j) / 10;
          const u = Math.floor(x + (dx * 0.5 + 3) * Math.cos(angle));
          const v = Math.floor(y + (dy * 0.5 + 3) * Math.sin(angle));
          const delta = data[v * w + u] - mean;
          if ((light ? -delta : delta) > contrast * 0.6) clear++;
        }
        if (clear < 18) return;
        // Una marca aislada tiene el centro más intenso que su periferia.
        const center = data[Math.floor(y) * w + Math.floor(x)];
        if ((light ? center - mean : mean - center) < -5) return;
        marks.push({ x, y, size, contrast });
      },
    );
    // Limita el coste incluso si ya hay muchos trazos en la hoja.
    const candidates = marks
      .sort((a, b) => b.contrast - a.contrast)
      .slice(0, 14);
    for (let a = 0; a < candidates.length - 3; a++)
      for (let b = a + 1; b < candidates.length - 2; b++)
        for (let c = b + 1; c < candidates.length - 1; c++)
          for (let d = c + 1; d < candidates.length; d++) {
            const group = [
              candidates[a],
              candidates[b],
              candidates[c],
              candidates[d],
            ];
            const sizes = group.map((p) => p.size);
            if (Math.min(...sizes) < 0.55 * Math.max(...sizes)) continue;
            if (candidates[d].contrast < candidates[a].contrast * 0.6) continue;

            const q = orderCorners(group);
            if (!validQuad(q, w * h * 0.045)) continue;
            const lengths = q.map((p, i) => distance(p, q[(i + 1) % 4]));
            if (lengths.some((value, i) => value < lengths[(i + 2) % 4] * 0.6))
              continue;
            const quality = area(q) * candidates[d].contrast;
            if (
              best &&
              q.some((p) =>
                best!.every(
                  (b) => distance(b, p) > Math.min(...lengths) * 0.15,
                ),
              )
            ) {
              alternative = Math.max(alternative, Math.min(score, quality));
            }
            if (quality > score) {
              best = q;
              score = quality;
            }
          }
  }
  // Cuando compiten dos áreas distintas, espera otra vista o los toques
  // del usuario en vez de anclar cuatro detalles de una escena recargada.
  return alternative > score * 0.78 ? null : best;
}
