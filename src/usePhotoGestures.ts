import {
  useRef,
  type Dispatch,
  type PointerEvent,
  type SetStateAction,
} from "react";
import type { Crop, Point } from "./crop";

function point(e: PointerEvent<HTMLElement>) {
  const box = e.currentTarget.getBoundingClientRect();
  return {
    x: (e.clientX - box.left) / box.width - 0.5,
    y: (e.clientY - box.top) / box.height - 0.5,
  };
}

function gesture(points: Map<number, Point>, aspect: number) {
  const [a, b = a] = points.values();
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.hypot((a.x - b.x) * aspect, a.y - b.y),
  };
}

// Las coordenadas pertenecen al marco fijo, nunca a la imagen transformada.
export function usePhotoGestures(
  update: Dispatch<SetStateAction<Crop>>,
  transform: (prev: Crop, scale: number, from: Point, to: Point) => Crop,
) {
  const points = useRef(new Map<number, Point>()).current;
  function end(e: PointerEvent<HTMLElement>) {
    points.delete(e.pointerId);
  }
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0 || points.size >= 2) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      points.set(e.pointerId, point(e));
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (!points.has(e.pointerId)) return;
      // En el calco el marco puede ser rectangular. Mide los dos ejes en la misma unidad.
      const aspect = e.currentTarget.clientWidth / e.currentTarget.clientHeight;
      const before = gesture(points, aspect);
      points.set(e.pointerId, point(e));
      const after = gesture(points, aspect);
      const scale = before.distance ? after.distance / before.distance : 1;
      update((prev) =>
        transform(prev, prev.zoom * scale, before.center, after.center),
      );
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
  };
}
