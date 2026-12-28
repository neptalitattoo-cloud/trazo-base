import { art, type Category } from "./catalog";
import { sketchSteps } from "./engine";

// Las seis plantillas se comparten entre la portada y el visor. Una petición
// pendiente también se comparte y una que falla se puede volver a intentar.
const cache = new Map<string, Promise<string[]>>();

export function practiceFrames(category: Category) {
  let frames = cache.get(category.id);
  if (!frames) {
    frames = sketchSteps(art(category, "sketch"), category).catch((error) => {
      cache.delete(category.id);
      throw error;
    });
    cache.set(category.id, frames);
  }
  return frames;
}

const interval = 900;
const finalPause = 2200;
const cycle = 8 * interval + finalPause;

// Un solo reloj para las tarjetas. Al volver a la pestaña se salta directamente
// al paso actual sin tener que reproducir las transiciones pendientes.
export function previewAt(elapsed: number) {
  const phase = elapsed % cycle;
  const step = Math.min(9, Math.floor(phase / interval) + 1);
  return { step, delay: (step === 9 ? cycle : step * interval) - phase };
}
