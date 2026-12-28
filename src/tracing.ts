import type { Crop } from "./crop";

export type TraceSource = { frames: readonly string[]; step: number };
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
    transform: `translate(${x * 100}%, ${y * 100}%) scale(${zoom}) scaleX(${flipped ? -1 : 1}) rotate(${angle}deg)`,
  };
}
