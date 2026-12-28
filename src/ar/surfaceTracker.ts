import {
  detectMarks,
  detectWhitePaper,
  validQuad,
  type GrayFrame,
} from "./detection";
import { distance, type Quad } from "./homography";
import {
  capturePatches,
  consistentMotion,
  hasTexture,
  trackPatches,
} from "./patches";

export type SurfaceMode = "paper" | "marks";
export type SurfacePose = {
  status: "searching" | "anchored" | "holding" | "untextured";
  quad: Quad | null;
};

// Un adaptador nativo puede aportar sus propias muestras. La salida siempre
// describe las esquinas en píxeles de la imagen antes de recortar con cover.
export interface SurfaceTracker<Sample = GrayFrame> {
  update(sample: Sample): SurfacePose;
  anchor(sample: Sample, quad: Quad): SurfacePose;
  reset(): void;
}

const movement = (a: Quad, b: Quad) =>
  Math.max(...a.map((p, i) => distance(p, b[i])));

// Mantiene la identidad de las esquinas al girar más allá de la diagonal.
function align(q: Quad, previous: Quad) {
  let best = q;
  for (let i = 1; i < 4; i++) {
    const candidate = q.map((_, j) => q[(i + j) % 4]) as Quad;
    if (movement(candidate, previous) < movement(best, previous))
      best = candidate;
  }
  return best;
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

export class WebSurfaceTracker implements SurfaceTracker {
  private pose: Quad | null = null;
  private raw: Quad | null = null;
  private prediction: Quad | null = null;
  private pending: Quad | null = null;
  private patches: ReturnType<typeof capturePatches> = [];
  private lost = 0;
  private textured = true;

  constructor(private mode: SurfaceMode) {}

  reset() {
    this.pose = this.raw = this.prediction = this.pending = null;
    this.patches = [];
    this.lost = 0;
    this.textured = true;
  }

  anchor(frame: GrayFrame, q: Quad): SurfacePose {
    this.reset();
    if (!validQuad(q, 100)) return { status: "searching", quad: null };
    if (this.mode === "marks") {
      this.patches = capturePatches(frame, q);
      this.textured = this.patches.every(hasTexture);
    }
    this.raw = this.pose = q;
    if (!this.textured) return { status: "untextured", quad: q };
    return { status: "anchored", quad: q };
  }

  private hold(): SurfacePose {
    this.lost++;
    this.prediction = null;
    return { status: this.pose ? "holding" : "searching", quad: this.pose };
  }

  update(frame: GrayFrame): SurfacePose {
    let candidate: Quad | null = null;
    if (this.mode === "marks" && this.raw) {
      if (!this.textured) return { status: "untextured", quad: this.pose };
      const broad = this.lost > 1 && this.lost % 4 === 0;
      candidate = trackPatches(
        frame,
        this.patches,
        this.raw,
        this.prediction ?? this.raw,
        broad ? 34 : 14,
      );
      if (!candidate && !broad && !this.pending) return this.hold();
    }
    if (!candidate) {
      const detected =
        this.mode === "paper" ? detectWhitePaper(frame) : detectMarks(frame);
      if (!detected) {
        this.pending = null;
        return this.hold();
      }
      candidate = this.raw ? align(detected, this.raw) : detected;
      if (this.mode === "marks" && this.raw) {
        // Tras una oclusión larga, usa las marcas globales como predicción.
        // Verifica de nuevo los parches para no saltar a trazos recién hechos.
        candidate = trackPatches(frame, this.patches, this.raw, candidate, 6);
        if (!candidate) {
          this.pending = null;
          return this.hold();
        }
      }
      // Confirma la adquisición y cualquier salto grande en dos imágenes.
      const limit = Math.max(frame.width, frame.height) * 0.09;
      if (
        !this.raw ||
        this.mode === "marks" ||
        movement(this.raw, candidate) > limit ||
        !consistentMotion(this.raw, candidate)
      ) {
        const previous = this.pending;
        this.pending = candidate;
        if (
          !previous ||
          movement(candidate, previous) > Math.max(3, limit * 0.25)
        )
          return this.hold();
        return this.anchor(frame, candidate);
      }
    }
    this.pending = null;
    this.lost = 0;
    const previous = this.raw;
    this.prediction = previous
      ? (candidate.map((p, i) => ({
          x: p.x + 0.65 * (p.x - previous[i].x),
          y: p.y + 0.65 * (p.y - previous[i].y),
        })) as Quad)
      : null;
    this.raw = candidate;
    this.pose = this.pose ? smooth(this.pose, candidate) : candidate;
    return { status: "anchored", quad: this.pose };
  }
}
