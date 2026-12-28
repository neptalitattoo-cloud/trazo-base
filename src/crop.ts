export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
// Desplazamiento en fracciones del lado visible, independiente del tamaño en pantalla.
export type Crop = Point & { zoom: number };
export const centered: Crop = { x: 0, y: 0, zoom: 1 };
export const maxZoom = 5;
export const photoSize = 900;

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

export function transformCrop(
  image: Size,
  crop: Crop,
  scale: number,
  from: Point = centered,
  to: Point = from,
): Crop {
  const zoom = clamp(scale, 1, maxZoom);
  const side = Math.min(image.width, image.height) / zoom;
  // El punto de la foto bajo los dedos sigue al centro del gesto.
  function offset(axis: "x" | "y", length: number) {
    const limit = (length / side - 1) / 2;
    if (limit === 0) return 0;
    return clamp(
      to[axis] + ((crop[axis] - from[axis]) * zoom) / crop.zoom,
      -limit,
      limit,
    );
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
