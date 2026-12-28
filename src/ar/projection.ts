import type { Size } from "../crop";
import {
  computeHomography,
  coverMapping,
  distance,
  homographyToCssMatrix3d,
  project,
  rectangle,
  type Point,
  type Quad,
} from "./homography";

// Fijar la proporción al adquirir la superficie evita que el dibujo respire
// o cambie de escala cuando cambia la perspectiva.
export function planeAspect(q: Quad) {
  return (
    (distance(q[0], q[1]) + distance(q[2], q[3])) /
    (distance(q[1], q[2]) + distance(q[3], q[0]))
  );
}

export function projectPlane(corners: Quad, aspect: number, stage: Size) {
  const width = Math.round(720 * Math.min(1, aspect)),
    height = Math.round(720 / Math.max(1, aspect));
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
