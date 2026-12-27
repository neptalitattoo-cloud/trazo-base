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
  const img = await decode(src),
    c = canvas(900),
    s = 900 / Math.max(img.width, img.height);
  c.fillStyle = "white";
  c.fillRect(0, 0, 900, 900);
  c.drawImage(
    img,
    (900 - img.width * s) / 2,
    (900 - img.height * s) / 2,
    img.width * s,
    img.height * s,
  );
  return c.canvas.toDataURL("image/jpeg", 0.92);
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
  c.lineWidth = 0.32;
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
  } else if (id === "hand") {
    line(50, 98, 51, 58, 50, 3);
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
    const f = id === "paper",
      d = f ? 5 : 0;
    oval(51, 34 + d, f ? 25 : 27, 28);
    if (n >= 2) line(41, 9 + d, 36, 38 + d, 34, 51 + d, 39, 74 + d);
    if (n >= 3) line(17, 41 + d, 79, 34 + d);
    if (n >= 4) {
      oval(67, 39 + d, 10, 16);
      line(
        25,
        41 + d,
        31,
        65 + d,
        37,
        73 + d,
        45,
        73 + d,
        66,
        61 + d,
        73,
        41 + d,
      );
      line(27, 54 + d, 61, 51 + d);
      line(30, 61 + d, 56, 59 + d);
    }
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
export async function local(photo: string, cat: Category) {
  const w = 720,
    c = canvas(w);
  c.drawImage(await decode(photo), 0, 0, w, w);
  const frame = c.getImageData(0, 0, w, w),
    { gray, edge } = pencil(frame.data, w);
  return Array.from({ length: 9 }, (_, j) => {
    const n = j + 1;
    for (let i = 0; i < gray.length; i++) {
      const hatch = ((i % w) + Math.floor(i / w)) % 6 === 0 ? 1.18 : 0.91;
      const ink =
        Math.max(0, edge[i] - Math.max(0, 6 - n) * 25) *
          [0, 0, 0.12, 0.25, 0.48, 0.8, 1, 0.93, 0.82, 0.72][n] +
        gray[i] * hatch * Math.max(0, n - 5) * 0.19;
      const v = 255 - ink;
      frame.data[4 * i] = frame.data[4 * i + 1] = frame.data[4 * i + 2] = v;
    }
    c.putImageData(frame, 0, 0);
    c.globalAlpha = Math.min(1, (9 - n) / 4);
    guides(cat.id, n, c);
    c.globalAlpha = 1;
    return c.canvas.toDataURL("image/jpeg", 0.9);
  });
}
