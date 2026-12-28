export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
// Desplazamiento en fracciones del lado visible, independiente del tamaño en pantalla.
export type Crop = Point & { zoom: number };
export const centered: Crop = { x: 0, y: 0, zoom: 1 };
export const maxZoom = 5;
export const photoSize = 900;

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

// Mantiene el mismo punto de la foto bajo el centro del gesto en ambos editores.
function anchored(crop: Crop, zoom: number, from: Point, to: Point): Crop {
  const ratio = zoom / crop.zoom;
  return {
    zoom,
    x: to.x + (crop.x - from.x) * ratio,
    y: to.y + (crop.y - from.y) * ratio,
  };
}

// Al comparar sí se puede reducir la foto y dejar márgenes. Mantén al menos
// una franja del 10 % del marco a la vista para poder recuperarla.
export function transformReference(
  crop: Crop,
  scale: number,
  from: Point = centered,
  to: Point = from,
): Crop {
  const zoom = clamp(scale, 0.5, 2);
  const { x, y } = anchored(crop, zoom, from, to);
  const limit = (1 + zoom) / 2 - 0.1;
  return { zoom, x: clamp(x, -limit, limit), y: clamp(y, -limit, limit) };
}

export function transformCrop(
  image: Size,
  crop: Crop,
  scale: number,
  from: Point = centered,
  to: Point = from,
): Crop {
  const zoom = clamp(scale, 1, maxZoom);
  const side = Math.min(image.width, image.height) / zoom;
  const next = anchored(crop, zoom, from, to);
  function offset(axis: "x" | "y", length: number) {
    const limit = (length / side - 1) / 2;
    if (limit === 0) return 0;
    return clamp(next[axis], -limit, limit);
  }
  return { zoom, x: offset("x", image.width), y: offset("y", image.height) };
}

export function paintCrop(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource & Size,
  crop: Crop,
) {
  const { zoom, x, y } = transformCrop(image, crop, crop.zoom);
  const side = Math.min(image.width, image.height) / zoom;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, photoSize, photoSize);
  ctx.drawImage(
    image,
    (image.width - side) / 2 - x * side,
    (image.height - side) / 2 - y * side,
    side,
    side,
    0,
    0,
    photoSize,
    photoSize,
  );
}

export function exportCrop(image: CanvasImageSource & Size, crop = centered) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = photoSize;
  paintCrop(canvas, image, crop);
  return canvas.toDataURL("image/jpeg", 0.92);
}
