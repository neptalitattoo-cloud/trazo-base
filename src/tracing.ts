import { centered, transformReference, type Crop, type Size } from "./crop";

export type TraceSource = {
  frames: readonly string[];
  step: number;
  id?: string;
  template?: boolean;
  style?: string;
};
export type OpenTrace = (source: TraceSource | null) => void;

export function selectTraceStep(
  source: TraceSource,
  step: number,
): TraceSource {
  if (!Number.isInteger(step) || step < 1 || step > source.frames.length)
    return source;
  return { ...source, step };
}

export function referenceStyle(
  { x, y, zoom }: Crop,
  angle: number,
  flipped: boolean,
  opacity: number,
) {
  return {
    opacity: opacity / 100,
    transform: `translate(${x * 100}%, ${y * 100}%) scale(${zoom}) rotate(${angle}deg) scaleX(${flipped ? -1 : 1})`,
  };
}

// Quita el blanco común a los tres canales. Sobre papel blanco se recupera
// el color original y sobre un fondo oscuro se conserva el pigmento.
export function removePaper(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const white = Math.min(data[i], data[i + 1], data[i + 2]);
    const ink = 255 - white;
    if (ink < 6) {
      data[i + 3] = 0;
      continue;
    }
    for (let j = i; j < i + 3; j++) data[j] = ((data[j] - white) * 255) / ink;
    data[i + 3] *= ink / 255;
  }
}

export function nudge(position: Crop, dx: number, dy: number) {
  return transformReference(position, position.zoom, centered, {
    x: dx / 200,
    y: dy / 200,
  });
}

export function defaultFraming(camera: boolean) {
  return {
    position: centered,
    angle: 0,
    tilt: 0,
    flipped: false,
    opacity: camera ? 55 : 100,
    zoom: 1,
    grid: false,
  };
}
export type Framing = ReturnType<typeof defaultFraming>;
type Progress = Framing & { step: number };

// Sólo se guardan los ajustes. Ni las imágenes ni las referencias de cámara
// tienen una orientación fiable entre sesiones.
export function saveProgress(id: string | undefined, progress: Progress) {
  if (!id) return;
  try {
    localStorage.setItem("trazo.calco." + id, JSON.stringify(progress));
  } catch {
    // Se puede seguir calcando aunque el almacenamiento esté bloqueado.
  }
}

export function loadProgress({ id, frames }: TraceSource): Progress | null {
  if (!id) return null;
  try {
    const p = JSON.parse(localStorage.getItem("trazo.calco." + id) || "null");
    if (
      !p ||
      ![
        p.position?.x,
        p.position?.y,
        p.position?.zoom,
        p.angle,
        p.opacity,
      ].every(Number.isFinite) ||
      typeof p.flipped !== "boolean" ||
      typeof p.grid !== "boolean" ||
      p.angle < -180 ||
      p.angle > 180 ||
      p.opacity < 10 ||
      p.opacity > 100 ||
      ![0.5, 1, 2].includes(p.zoom) ||
      (p.tilt !== undefined &&
        (!Number.isFinite(p.tilt) || Math.abs(p.tilt) > 45)) ||
      !Number.isInteger(p.step) ||
      p.step < 1 ||
      p.step > frames.length
    )
      return null;
    return {
      position: transformReference(p.position, p.position.zoom),
      angle: p.angle,
      tilt: p.tilt ?? 0,
      opacity: p.opacity,
      zoom: p.zoom,
      flipped: p.flipped,
      grid: p.grid,
      step: p.step,
    };
  } catch {
    return null;
  }
}

export function resizeNotice(base: Size, current: Size) {
  return (
    Math.abs(current.width - base.width) > base.width * 0.15 ||
    Math.abs(current.height - base.height) > base.height * 0.15
  );
}
