import { useEffect, useState } from "react";
import { categories, type Category } from "./catalog";
import { decode } from "./engine";

// Origen y lado de la cuadrícula medidos en los originales de 1024 px.
// Los tercios exactos cortarían los hombros del gato o los tallos.
const sheets: Record<
  string,
  { file: string; x?: number; y?: number; side?: number }
> = {
  portrait: { file: "sheet-rostros.webp" },
  hand: { file: "sheet-cuerpo.webp" },
  animal: { file: "sheet-animales.webp", x: 20, y: 34, side: 330 },
  landscape: { file: "sheet-paisajes.webp" },
  botanical: { file: "sheet-flores.webp", y: 10, side: 341 },
  skull: { file: "sheet-objetos.webp" },
  anime: { file: "sheet-anime.webp" },
  // Los hombros llegan hasta el límite entre columnas (341 y 682 px).
  couple: { file: "sheet-parejas.webp", y: 1, side: 1024 / 3 },
  car: { file: "sheet-autos.webp" },
  fruit: { file: "sheet-frutas.webp" },
};

async function readSheet(category: Category) {
  const { file, x = 0, y = 0, side = 342 } = sheets[category.id];
  const image = await decode(import.meta.env.BASE_URL + "art/" + file);
  const canvas = document.createElement("canvas");
  const margin = 4;
  canvas.width = canvas.height = Math.ceil(side) + 2 * margin;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";

  return Array.from({ length: 9 }, (_, i) => {
    const col = i % 3,
      row = Math.floor(i / 3);
    const cut = (n: number) => Math.floor(n * side);
    const left = x + cut(col);
    const top = y + cut(row);
    // La última fila o columna puede terminar en el borde del archivo.
    // Completa el papel en blanco sin estirar ni recomprimir los trazos.
    const w = Math.min(x + cut(col + 1), image.width) - left;
    const h = Math.min(y + cut(row + 1), image.height) - top;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, left, top, w, h, margin, margin, w, h);
    return canvas.toDataURL("image/png");
  });
}

// Inicio, Galería y Modo calco comparten también las lecturas en curso.
const cache = new Map<string, Promise<string[]>>();

export function practiceFrames(category: Category) {
  let frames = cache.get(category.id);
  if (!frames) {
    frames = readSheet(category).catch((error) => {
      cache.delete(category.id);
      throw error;
    });
    cache.set(category.id, frames);
  }
  return frames;
}

type PracticeSheets = Partial<Record<string, string[] | null>>;

export function usePracticeSheets() {
  const [frames, setFrames] = useState<PracticeSheets>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    for (const cat of categories) {
      practiceFrames(cat)
        .catch(() => null)
        .then((sheet) => {
          if (active) setFrames((prev) => ({ ...prev, [cat.id]: sheet }));
        });
    }
    return () => {
      active = false;
    };
  }, [attempt]);
  return { frames, retry: () => setAttempt((n) => n + 1) };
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
