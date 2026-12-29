import type { Size } from "../crop";
import {
  computeHomography,
  coverMapping,
  homographyToCssMatrix3d,
  project,
  rectangle,
  type Point,
  type Quad,
} from "./homography";

// Aproximación para una cámara principal de móvil con un campo de unos 64°.
// El zoom de pantalla no modifica la focal de los fotogramas del analizador.
export function mobileFocal(frame: Size, opticalZoom = 1) {
  return 0.8 * Math.max(frame.width, frame.height) * opticalZoom;
}

// Las dos primeras columnas de H (cuadrado unidad -> foto) son los puntos
// de fuga homogéneos de los lados. Al aplicar K⁻¹ son vectores ortogonales
// cuyas longitudes tienen la proporción física de la hoja (Zhang y He).
export function planeAspect(q: Quad, frame: Size, focal = mobileFocal(frame)) {
  const h = computeHomography(rectangle(1, 1), q);
  const axis = (i: number) => ({
    x: h[i] - (frame.width / 2) * h[i + 6],
    y: h[i + 3] - (frame.height / 2) * h[i + 6],
    z: h[i + 6],
  });
  const a = axis(0),
    b = axis(1);
  // Con un punto de fuga casi en el infinito un píxel de error puede
  // cambiar por completo la focal. En ese caso mantenemos la aproximación.
  const converges = (p: typeof a) =>
    Math.abs(p.z * focal) > 0.06 * Math.hypot(p.x, p.y);
  if (converges(a) && converges(b)) {
    const f2 = -(a.x * b.x + a.y * b.y) / (a.z * b.z);
    const f = Math.sqrt(f2);
    if (f > focal * 0.45 && f < focal * 2.2) focal = f;
  }
  const length = (p: typeof a) => Math.hypot(p.x, p.y, p.z * focal);
  return Math.min(5, Math.max(0.2, length(a) / length(b)));
}

export function projectPlane(corners: Quad, aspect: number, stage: Size) {
  const width = Math.round(720 * Math.min(1, aspect)),
    height = Math.round(720 / Math.max(1, aspect));
  return mapPlane(corners, { width, height }, stage);
}

function mapPlane(corners: Quad, { width, height }: Size, stage: Size) {
  const rect = rectangle(width, height);
  const h = computeHomography(rect, corners);
  const inverse = computeHomography(corners, rect);
  return {
    style: {
      width,
      height,
      transform: homographyToCssMatrix3d(h, width, height),
    },
    aspect: width / height,
    // El gesto llega en fracciones del marco, con (0,0) en el centro.
    toPlane: ({ x, y }: Point) => {
      const p = project(inverse, {
        x: (x + 0.5) * stage.width,
        y: (y + 0.5) * stage.height,
      });
      return { x: p.x / width - 0.5, y: p.y / height - 0.5 };
    },
  };
}

// Una inclinación positiva aleja el borde superior. El centro permanece
// sobre el eje óptico. Tanto el gesto como el dibujo usan la misma H.
export function tiltedPlane(
  stage: Size,
  degrees: number,
  focal = mobileFocal(stage),
) {
  const { width, height } = stage;
  const radians = (degrees * Math.PI) / 180;
  const corners = rectangle(width, height).map(({ x, y }) => {
    const v = y - height / 2;
    const w = 1 - (v * Math.sin(radians)) / Math.max(focal, height * 0.5);
    return {
      x: width / 2 + (x - width / 2) / w,
      y: height / 2 + (v * Math.cos(radians)) / w,
    };
  }) as Quad;
  return mapPlane(corners, stage, stage);
}

export function cameraMapping(
  frame: Size,
  video: Size,
  stage: Size,
  zoom: number,
) {
  const mapping = coverMapping(frame, video, stage, zoom);
  return {
    ...mapping,
    visible: (p: Point) => {
      const { x, y } = mapping.toStage(p);
      return x >= 0 && y >= 0 && x <= stage.width && y <= stage.height;
    },
  };
}
