import { exportCrop } from "./crop";
import type { Category } from "./catalog";
export async function decode(src: string) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return img;
}
function canvas(w: number, h = w) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  return el.getContext("2d", { willReadFrequently: true })!;
}
export async function normalize(src: string) {
  return exportCrop(await decode(src));
}
export function splitSheet(
  img: CanvasImageSource & { width: number; height: number },
) {
  const w = img.width / 3,
    h = img.height / 3;
  if (w < 1 || h < 1) throw Error("Lámina incompleta");
  return Array.from({ length: 9 }, (_, i) => {
    const c = canvas(Math.floor(w), Math.floor(h));
    c.drawImage(
      img,
      (i % 3) * w,
      Math.floor(i / 3) * h,
      w,
      h,
      0,
      0,
      c.canvas.width,
      c.canvas.height,
    );
    return c.canvas.toDataURL("image/jpeg", 0.95);
  });
}
export function guides(id: string, n: number, c: CanvasRenderingContext2D) {
  c.save();
  c.scale(c.canvas.width / 100, c.canvas.height / 100);
  c.strokeStyle = "#466690";
  c.lineWidth = n <= 3 ? 0.62 : 0.36;
  c.lineCap = "round";
  c.lineJoin = "round";
  function line(...p: number[]) {
    c.beginPath();
    for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.stroke();
  }
  function oval(x: number, y: number, a: number, b = a, r = 0) {
    c.beginPath();
    c.ellipse(x, y, a, b, r, 0, 2 * Math.PI);
    c.stroke();
  }
  if (id === "landscape") {
    line(3, 55, 97, 55);
    line(3, 49, 44, 58, 97, 62);
    if (n >= 2) line(0, 36, 19, 21, 30, 26, 54, 10, 87, 38, 100, 26);
    if (n >= 3) line(46, 100, 77, 78, 54, 55, 88, 78, 69, 100);
    if (n >= 4) line(0, 45, 34, 52, 68, 31, 100, 51);
  } else if (id === "botanical") {
    oval(50, 39, 42, 38);
    if (n >= 2) {
      oval(50, 39, 10);
      line(50, 49, 49, 100);
    }
    for (let j = 0; j < 8 && n >= 3; j++) {
      c.save();
      c.translate(50, 39);
      c.rotate((j * Math.PI) / 4 + 0.25);
      line(0, 0, 0, 38);
      if (n >= 4) oval(0, 23, 11, 16);
      c.restore();
    }
  } else if (id === "animal") {
    line(50, 16, 51, 54, 50, 96);
    line(30, 75, 50, 66, 70, 75);
    line(26, 34, 50, 27, 74, 34);
    if (n >= 2) {
      oval(50, 43, 31, 26);
      oval(50, 95, 34, 33);
    }
    if (n >= 3) {
      line(19, 32, 21, 3, 39, 20);
      line(61, 20, 79, 3, 81, 32);
      line(22, 40, 78, 40);
    }
    if (n >= 4) {
      oval(39, 40, 5, 4);
      oval(62, 40, 5, 4);
      oval(51, 57, 12, 8);
    }
  } else if (id === "hand") {
    line(50, 98, 51, 58, 50, 3);
    line(16, 37, 36, 61, 51, 58, 72, 49);
    if (n >= 2) line(40, 84, 35, 41, 69, 42, 72, 59, 61, 84, 40, 84);
    for (const [x, y, a, b] of [
      [43, 65, 14, 37],
      [41, 45, 36, 7],
      [51, 44, 50, 3],
      [60, 44, 63, 8],
      [68, 47, 79, 22],
    ]) {
      if (n >= 3) line(x, y, a, b);
      if (n >= 4)
        for (let k = 0; k < 3; k++)
          oval(
            x + ((a - x) * (k + 0.5)) / 3,
            y + ((b - y) * (k + 0.5)) / 3,
            4,
            Math.hypot(a - x, b - y) / 6,
            Math.atan2(x - a, b - y),
          );
    }
  } else if (id === "skull") {
    oval(55, 34, 37, 33);
    if (n >= 2) line(39, 5, 30, 49, 22, 93);
    if (n >= 3) line(15, 53, 13, 87, 31, 95, 64, 76, 73, 53, 15, 53);
    if (n >= 4) {
      oval(22, 39, 7, 9);
      oval(48, 41, 13, 10);
      line(29, 46, 22, 57, 33, 58, 29, 46);
    }
  } else {
    oval(51, 39, 25, 28);
    if (n >= 2) {
      line(41, 14, 36, 43, 34, 56, 39, 79);
      line(17, 46, 79, 39);
    }
    if (n >= 3) {
      line(25, 46, 31, 70, 37, 78, 45, 78, 66, 66, 73, 46);
      line(27, 59, 61, 56);
      line(30, 66, 56, 64);
    }
    if (n >= 4) oval(67, 44, 10, 16);
  }
  c.restore();
}
export function pencil(data: Uint8ClampedArray, w: number) {
  const gray = new Float32Array(data.length / 4),
    edge = new Float32Array(gray.length);
  for (let i = 0; i < gray.length; i++)
    gray[i] =
      255 -
      (0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2]);
  for (let i = w * 2 + 2; i < gray.length - 2 * w - 2; i++) {
    if (i % w < 2 || i % w >= w - 2) continue;
    edge[i] = Math.min(
      220,
      Math.abs(gray[i] - gray[i - 2]) +
        Math.abs(gray[i] - gray[i - 2 * w]) +
        Math.max(
          0,
          4 * gray[i] -
            gray[i - 2] -
            gray[i + 2] -
            gray[i - 2 * w] -
            gray[i + 2 * w],
        ),
    );
  }
  return { gray, edge };
}
// En una foto propia o reencuadrada las plantillas de los ejemplos no encajan.
// Aproximamos los bordes por segmentos cada vez más cortos, orientados según
// el cambio de luminosidad en cada zona del encuadre.
function construction(gray: Float32Array, width: number) {
  return [120, 60, 30].map((size) => {
    const lines: number[][] = [];
    for (let top = 0; top < width; top += size) {
      for (let left = 0; left < width; left += size) {
        let dx = 0,
          dy = 0,
          x = 0,
          y = 0,
          weight = 0;
        for (let j = top + 1; j < top + size - 1; j += 2) {
          for (let i = left + 1; i < left + size - 1; i += 2) {
            const k = j * width + i;
            const gx = gray[k + 1] - gray[k - 1],
              gy = gray[k + width] - gray[k - width];
            const strength = Math.abs(gx) + Math.abs(gy);
            dx += gx;
            dy += gy;
            x += i * strength;
            y += j * strength;
            weight += strength;
          }
        }
        const magnitude = Math.hypot(dx, dy);
        if (magnitude < size * 12) continue;
        x /= weight;
        y /= weight;
        const length = (size * 0.53) / magnitude;
        lines.push([
          x - dy * length,
          y + dx * length,
          x + dy * length,
          y - dx * length,
        ]);
      }
    }
    return lines;
  });
}

export async function local(photo: string, cat: Category, custom = false) {
  const w = 720,
    c = canvas(w);
  c.drawImage(await decode(photo), 0, 0, w, w);
  const frame = c.getImageData(0, 0, w, w),
    { gray, edge } = pencil(frame.data, w),
    layers = custom ? construction(gray, w) : undefined;
  return Array.from({ length: 9 }, (_, j) => {
    const n = j + 1;
    const strength = [0, 0, 0, 0, 0.48, 0.8, 1, 1, 1, 1][n];
    for (let i = 0; i < gray.length; i++) {
      let ink = Math.max(0, edge[i] - Math.max(0, 6 - n) * 25) * strength;
      if (n >= 7) {
        const x = i % w,
          y = Math.floor(i / w);
        const tone = Math.max(0, gray[i] - 25);
        const hatch = (x + y + Math.floor(x / 32)) % 8;
        ink += tone * (hatch < 2 ? 0.33 : 0.05);
        if (n >= 8) ink += tone * ((x + 2 * y) % 13 < 2 ? 0.34 : 0.06);
        if (n === 9)
          ink += Math.max(0, tone - 70) * ((x - y) % 7 === 0 ? 0.6 : 0.16);
      }
      const v = 255 - ink;
      frame.data[4 * i] = frame.data[4 * i + 1] = frame.data[4 * i + 2] = v;
    }
    c.putImageData(frame, 0, 0);
    c.globalAlpha = Math.min(0.8, (9 - n) / 7);
    if (layers) {
      c.strokeStyle = "#738399";
      c.lineWidth = 1.6;
      c.beginPath();
      for (const layer of layers.slice(0, n)) {
        for (const [x, y, a, b] of layer) {
          c.moveTo(x, y);
          c.lineTo(a, b);
        }
      }
      c.stroke();
    } else guides(cat.id, n, c);
    c.globalAlpha = 1;
    return c.canvas.toDataURL("image/jpeg", 0.9);
  });
}

// Las plantillas ya tienen un dibujo a lápiz. Conservamos estos trazos en
// lugar de volver a sombrear la foto (y con ella el fondo de la referencia).
export async function sketchSteps(sketch: string, cat: Category) {
  const image = await decode(sketch);
  const w = 720;
  const c = canvas(w);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  c.drawImage(
    image,
    (image.naturalWidth - side) / 2,
    (image.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    w,
    w,
  );
  const pixels = c.getImageData(0, 0, w, w);
  const { gray, edge } = pencil(pixels.data, w);
  const frames: string[] = [];
  for (let n = 1; n <= 8; n++) {
    // Deja tiempo para pintar la interfaz y responder a los toques entre pasos.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (n <= 3) {
      c.fillStyle = "white";
      c.fillRect(0, 0, w, w);
    } else {
      const threshold = Math.max(0, 6 - n) * 32;
      for (let i = 0; i < gray.length; i++) {
        const contour =
          Math.max(0, edge[i] - threshold) * (n === 4 ? 0.6 : 0.85);
        let ink = contour;
        if (n >= 7) {
          const x = i % w,
            y = Math.floor(i / w);
          const hatch = (x + y) % 7 < 2 || (n === 8 && (x - y) % 8 === 0);
          ink =
            contour * (n === 7 ? 0.78 : 0.48) +
            gray[i] * (hatch ? 0.98 : n === 7 ? 0.18 : 0.54);
        }
        pixels.data[4 * i] =
          pixels.data[4 * i + 1] =
          pixels.data[4 * i + 2] =
            255 - ink;
      }
      c.putImageData(pixels, 0, 0);
    }
    c.globalAlpha = Math.min(1, (9 - n) / 6);
    guides(cat.id, n, c);
    c.globalAlpha = 1;
    frames.push(c.canvas.toDataURL("image/jpeg", 0.9));
  }
  return [...frames, sketch];
}
