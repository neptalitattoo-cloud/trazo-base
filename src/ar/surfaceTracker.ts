import {
  detectMarks,
  detectWhitePaper,
  validQuad,
  type GrayFrame,
} from "./detection";
import { distance, type Quad } from "./homography";
import { blur } from "./features";
import { captureReference, movement, relocalize } from "./reference";

export type SurfaceMode = "paper" | "marks";
export type SurfacePose = {
  status: "searching" | "anchored" | "holding" | "untextured";
  quad: Quad | null;
  uncertain?: boolean;
};

// Un adaptador nativo puede aportar sus propias muestras. La salida siempre
// describe las esquinas en píxeles de la imagen antes de recortar con cover.
export interface SurfaceTracker<Sample = GrayFrame> {
  update(sample: Sample): SurfacePose;
  anchor(sample: Sample, quad: Quad): SurfacePose;
  reset(): void;
  changeLens(): boolean;
  turnAround(): Quad | null;
}

function smooth(last: Quad, current: Quad) {
  const delta = movement(last, current);
  if (delta <= 0.75) return last;
  const weight = Math.min(0.9, 0.38 + delta * 0.055);
  return current.map((p, i) => {
    const a = last[i];
    if (distance(p, a) < 0.32) return a;
    return { x: a.x + (p.x - a.x) * weight, y: a.y + (p.y - a.y) * weight };
  }) as Quad;
}

// Compara con el último fotograma fiable, no con el fallo anterior. Así un
// paneo que termina sobre una mesa lisa no se confunde con una cámara quieta.
export function stillScene(a: GrayFrame, b: GrayFrame) {
  if (a.width !== b.width || a.height !== b.height) return false;
  let changed = 0,
    samples = 0;
  for (let y = 4; y < a.height; y += 8)
    for (let x = 4; x < a.width; x += 8) {
      const i = y * a.width + x;
      if (Math.abs(a.data[i] - b.data[i]) > 18) changed++;
      samples++;
    }
  return changed < samples * 0.035;
}

function opposite(q: Quad): Quad {
  return [q[2], q[3], q[0], q[1]];
}

// Energía del laplaciano tras el filtrado de ruido. La comparamos con
// la última vista fiable en vez de imponer un umbral de luz absoluto.
function sharpness({ data, width: w, height: h }: GrayFrame) {
  let energy = 0;
  for (let y = 1; y < h - 1; y += 2)
    for (let i = y * w + 1; i < (y + 1) * w - 1; i += 2) {
      const laplacian =
        4 * data[i] - data[i - 1] - data[i + 1] - data[i - w] - data[i + w];
      energy += laplacian * laplacian;
    }
  return energy / (w * h);
}

export class WebSurfaceTracker implements SurfaceTracker {
  private pose: Quad | null = null;
  private raw: Quad | null = null;
  private pending: Quad | null = null;
  private reference: ReturnType<typeof captureReference> | null = null;
  private lost = 0;
  private remembered: Quad | null = null;
  private seenAt = 0;
  private reliable: GrayFrame | null = null;
  private sharp = 0;
  private uncertain = false;

  constructor(private mode: SurfaceMode) {}

  reset() {
    this.pose = this.raw = this.pending = null;
    this.reference = this.reliable = this.remembered = null;
    this.uncertain = false;
    this.lost = 0;
    this.sharp = 0;
  }

  // Tras un cambio óptico los píxeles anteriores ya no identifican la
  // posición. Conserva la referencia para reconocer el mismo papel y su giro.
  changeLens() {
    if (!this.reference?.textured) {
      this.reset();
      return false;
    }
    this.raw = this.pose = this.pending = null;
    this.reliable = null;
    this.sharp = 0;
    this.uncertain = false;
    return true;
  }

  anchor(frame: GrayFrame, q: Quad): SurfacePose {
    this.reset();
    if (!validQuad(q, 100)) return { status: "searching", quad: null };
    this.reliable = blur(frame);
    this.sharp = sharpness(this.reliable);
    this.reference = captureReference(this.reliable, q, this.mode === "paper");
    this.pose = this.raw = q.map(({ x, y }) => ({ x, y })) as Quad;
    this.remembered = this.raw;
    this.seenAt = performance.now();
    return {
      status: this.reference.textured ? "anchored" : "untextured",
      quad: this.pose,
    };
  }

  turnAround() {
    if (!this.uncertain || !this.pose || !this.raw) return null;
    this.pose = opposite(this.pose);
    this.remembered = this.raw = opposite(this.raw);
    this.pending = null;
    return this.pose;
  }

  private hold(frame: GrayFrame, age: number, blurred = false): SurfacePose {
    if (
      this.pose &&
      ++this.lost <= 12 &&
      age < 850 &&
      (this.lost <= 3 ||
        blurred ||
        (this.reliable && stillScene(this.reliable, frame)))
    )
      return { status: "holding", quad: this.pose };
    this.raw = this.pose = null;
    return { status: "searching", quad: null };
  }

  update(frame: GrayFrame): SurfacePose {
    if (this.reference && !this.reference.textured)
      return { status: "untextured", quad: this.pose };
    const image = blur(frame);
    const detected =
      this.mode === "paper" ? detectWhitePaper(image) : detectMarks(image);
    const now = performance.now();
    const age = now - this.seenAt;
    // Un intervalo largo sin fotogramas (pestaña oculta) también es una pérdida.
    if (age > 4000) this.raw = this.pose = this.remembered = null;
    const match = this.reference
      ? relocalize(this.reference, image, detected, this.raw, this.remembered)
      : null;
    const q = this.reference ? match?.q : detected;
    const jump = Math.max(frame.width, frame.height) * 0.09;
    const pending = this.pending;
    this.pending = null;
    const sharp = sharpness(image);
    const blurred = sharp > 0 && sharp < this.sharp * 0.35;
    if (!q || (!this.pose && match?.weak))
      return this.hold(image, age, blurred);
    if (this.raw && this.pose && match) {
      const delta = movement(this.raw, q);
      if (blurred || match.weak || (match.partial && delta <= 3)) {
        // Nunca realimentar ni el filtro ni la referencia con una estimación
        // dudosa, aunque se repita durante muchos fotogramas.
        if (delta > jump) return this.hold(image, age);
        this.seenAt = now;
        return {
          status:
            !blurred && !match.weak && delta <= 0.75 ? "anchored" : "holding",
          quad: this.pose,
        };
      }
    }
    if (!this.raw || movement(this.raw, q) > jump) {
      if (!pending || movement(pending, q) > Math.max(4, jump * 0.4)) {
        this.pending = q;
        return this.hold(image, age);
      }
      // La adquisición inicial es la única que captura una referencia.
      if (!this.reference) return this.anchor(frame, q);
      this.pose = null;
    }
    this.uncertain =
      !!match?.ambiguous && (this.uncertain || this.lost > 0 || !this.pose);
    this.lost = 0;
    this.seenAt = now;
    this.reliable = image;
    this.sharp = sharp;
    this.remembered = this.raw = q;
    this.pose = this.pose ? smooth(this.pose, q) : q;
    return this.uncertain
      ? { status: "anchored", quad: this.pose, uncertain: true }
      : { status: "anchored", quad: this.pose };
  }
}
