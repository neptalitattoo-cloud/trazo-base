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
};

// Un adaptador nativo puede aportar sus propias muestras. La salida siempre
// describe las esquinas en píxeles de la imagen antes de recortar con cover.
export interface SurfaceTracker<Sample = GrayFrame> {
  update(sample: Sample): SurfacePose;
  anchor(sample: Sample, quad: Quad): SurfacePose;
  reset(): void;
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
  private pending: Quad | null = null;
  private reference: ReturnType<typeof captureReference> | null = null;
  private lost = 0;

  constructor(private mode: SurfaceMode) {}

  reset() {
    this.pose = this.raw = this.pending = null;
    this.reference = null;
    this.lost = 0;
  }

  anchor(frame: GrayFrame, q: Quad): SurfacePose {
    this.reset();
    if (!validQuad(q, 100)) return { status: "searching", quad: null };
    this.reference = captureReference(blur(frame), q, this.mode === "paper");
    this.pose = this.raw = q.map(({ x, y }) => ({ x, y })) as Quad;
    return {
      status: this.reference.textured ? "anchored" : "untextured",
      quad: this.pose,
    };
  }

  private hold(): SurfacePose {
    if (this.pose && ++this.lost <= 3)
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
    const q = this.reference
      ? relocalize(this.reference, image, detected, this.raw)
      : detected;
    const jump = Math.max(frame.width, frame.height) * 0.09;
    const pending = this.pending;
    this.pending = null;
    if (!q) return this.hold();
    if (!this.raw || movement(this.raw, q) > jump) {
      if (!pending || movement(pending, q) > Math.max(4, jump * 0.4)) {
        this.pending = q;
        return this.hold();
      }
      // La adquisición inicial es la única que captura una referencia.
      if (!this.reference) return this.anchor(frame, q);
      this.pose = null;
    }
    this.lost = 0;
    this.raw = q;
    this.pose = this.pose ? smooth(this.pose, q) : q;
    return { status: "anchored", quad: this.pose };
  }
}
