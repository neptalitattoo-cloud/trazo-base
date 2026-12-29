import { original, scene } from "./surfaceScene";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  computeHomography,
  cross,
  coverMapping,
  distance,
  homographyToCssMatrix3d,
  project,
  rectangle,
  type Quad,
  type Point,
} from "../src/ar/homography";
import {
  detectMarks,
  detectWhitePaper,
  grayscale,
  orderCorners,
  type GrayFrame,
} from "../src/ar/detection";
import {
  capturePatches,
  consistentMotion,
  trackPatches,
} from "../src/ar/patches";
import { blur } from "../src/ar/features";
import { WebSurfaceTracker } from "../src/ar/surfaceTracker";
import { projectPlane } from "../src/ar/projection";
import { selectTraceStep } from "../src/tracing";
import { TraceArtwork, TraceSteps } from "../src/TraceControls";

const skew: Quad = [
  { x: 52, y: 34 },
  { x: 263, y: 55 },
  { x: 278, y: 215 },
  { x: 26, y: 190 },
];
const rotated: Quad = [
  { x: 81, y: 16 },
  { x: 274, y: 83 },
  { x: 226, y: 221 },
  { x: 33, y: 154 },
];
const shift = (q: Quad, dx: number, dy: number) =>
  q.map(({ x, y }) => ({ x: x + dx, y: y + dy })) as Quad;

function blank(shade: number): GrayFrame {
  return {
    width: 320,
    height: 240,
    data: new Uint8Array(320 * 240).fill(shade),
  };
}
function paper(q: Quad) {
  const frame = blank(43);
  for (let y = 0; y < frame.height; y++)
    for (let x = 0; x < frame.width; x++) {
      if (
        q.every(
          (p, i) => cross(p, q[(i + 1) % 4], { x: x + 0.5, y: y + 0.5 }) >= 0,
        )
      )
        frame.data[y * frame.width + x] = 214 + Math.floor(x / 12);
    }
  return frame;
}
function marks(q: Point[], background = 238) {
  const frame = blank(background);
  q.forEach(({ x, y }, i) => {
    for (let dx = -6; dx <= 6; dx++)
      for (let dy = -6; dy <= 6; dy++) {
        if (
          i % 2
            ? dx * dx + dy * dy <= 20
            : Math.abs(dx) <= 1 || Math.abs(dy) <= 1
        )
          frame.data[(y + dy) * frame.width + x + dx] =
            background > 100 ? 22 : 235;
      }
  });
  return frame;
}
function close(actual: Quad | null, expected: Quad, tolerance = 0.5) {
  expect(actual).not.toBeNull();
  actual!.forEach((p, i) =>
    expect(distance(p, expected[i])).toBeLessThan(tolerance),
  );
}

describe("Proyección sobre el papel", () => {
  it.each([skew, rotated, shift(skew, 900000, 510000)].map((q) => ({ q })))(
    "reproyecta esquinas, también en la matriz CSS ($q.0.x)",
    ({ q }) => {
      const rect = rectangle(1280, 720);
      const h = computeHomography(rect, q);
      close(rect.map((p) => project(h, p)) as Quad, q);
      const css = homographyToCssMatrix3d(h, 1280, 720);
      expect(css.startsWith("matrix3d(")).toBe(true);
      const m = css.slice(9, -1).split(",").map(Number);
      expect(m).toHaveLength(16);
      close(
        rect.map(({ x, y }) => {
          const w = m[3] * x + m[7] * y + m[15];
          return {
            x: (m[0] * x + m[4] * y + m[12]) / w,
            y: (m[1] * x + m[5] * y + m[13]) / w,
          };
        }) as Quad,
        q,
      );
    },
  );
  it("rechaza esquinas colineales y el cruce del horizonte", () => {
    expect(() => computeHomography(rectangle(20, 0), skew)).toThrow();
    expect(() =>
      computeHomography(skew, [skew[0], ...skew.slice(0, 3)] as Quad),
    ).toThrow();
    expect(() =>
      homographyToCssMatrix3d([1, 0, 0, 0, 1, 0, -0.01, 0, 1], 150, 100),
    ).toThrow();
  });
  it("compensa el recorte cover, el redondeo del canvas y el zoom de cámara", () => {
    const mapping = coverMapping(
      { width: 416, height: 234 },
      { width: 1920, height: 1080 },
      { width: 390, height: 540 },
      2,
    );
    expect(mapping.toStage({ x: 0, y: 0 })).toEqual({ x: -765, y: -270 });
    expect(mapping.toStage({ x: 208, y: 117 })).toEqual({ x: 195, y: 270 });
    const portrait = coverMapping(
      { width: 231, height: 416 },
      { width: 1000, height: 1801 },
      { width: 390, height: 400 },
      1,
    );
    expect(portrait.toStage({ x: 0, y: 0 }).y).toBeCloseTo(-151.195);
    close(
      skew.map((p) => portrait.toFrame(portrait.toStage(p))) as Quad,
      skew,
      1e-8,
    );
  });
  it("invierte la perspectiva para arrastrar y pellizcar en coordenadas del papel", () => {
    const stage = { width: 320, height: 240 };
    const plane = projectPlane(skew, 1.31, stage);
    const h = computeHomography(rectangle(1, 1), skew);
    const p = project(h, { x: 0.21, y: 0.83 });
    const local = plane.toPlane({ x: p.x / 320 - 0.5, y: p.y / 240 - 0.5 });
    expect(local.x).toBeCloseTo(-0.29);
    expect(local.y).toBeCloseTo(0.33);
  });
});

describe("Detección y estabilidad de la hoja", () => {
  it("convierte RGBA en luminancia sin mezclar el canal alfa", () => {
    const frame = grayscale({
      width: 3,
      height: 1,
      data: new Uint8ClampedArray([
        255, 0, 0, 0, 0, 255, 0, 255, 0, 0, 255, 255,
      ]),
    } as ImageData);
    expect([...frame.data]).toEqual([76, 149, 28]);
  });
  it.each(
    [shift(rectangle(230, 150), 35, 38), skew, rotated].map((q) => ({ q })),
  )(
    "extrae TL, TR, BR, BL bajo inclinación, ruido y tinta ($q.0.y)",
    ({ q }) => {
      const frame = paper(q);
      for (let i = 0; i < frame.data.length; i += 257) frame.data[i] = 205;
      for (let x = 95; x < 205; x++)
        for (let y = 90; y < 135; y++)
          if (x % 7 < 3) frame.data[y * 320 + x] = 12;
      close(detectWhitePaper(frame), q, 3);
    },
  );
  it("descarta escenas uniformes, figuras sin cuatro lados y papel cortado", () => {
    expect(detectWhitePaper(blank(212))).toBeNull();
    expect(detectWhitePaper(paper(shift(skew, -45, 0)))).toBeNull();
    const round = blank(31);
    for (let i = 0; i < round.data.length; i++)
      if (Math.hypot((i % 320) - 160, Math.floor(i / 320) - 120) < 85)
        round.data[i] = 254;
    expect(detectWhitePaper(round)).toBeNull();
  });
  it("confirma, suaviza y sigue la hoja durante una oclusión parcial", () => {
    const tracker = new WebSurfaceTracker("paper");
    const start = paper(skew);
    expect(tracker.update(start).status).toBe("searching");
    const first = tracker.update(start);
    expect(first.status).toBe("anchored");
    const moved = tracker.update(paper(shift(skew, 6, 0)));
    const dx = moved.quad![0].x - first.quad![0].x;
    expect(dx).toBeGreaterThan(0);
    expect(dx).toBeLessThan(6);
    const blocked = paper(skew);
    for (let y = 0; y < 90; y++) blocked.data.fill(42, y * 320, y * 320 + 94);
    const partial = tracker.update(blocked);
    expect(partial.status).toBe("anchored");
    close(partial.quad, skew, 4);
    const hold = tracker.update(blank(42));
    expect(hold.status).toBe("holding");
    expect(hold.quad).toBe(partial.quad);
    expect(tracker.update(start).status).toBe("anchored");
    for (let i = 0; i < 10; i++) tracker.update(start);
    const still = tracker.update(start);
    expect(tracker.update(start).quad).toBe(still.quad);
    tracker.reset();
    expect(tracker.update(start).quad).toBeNull();
  });
});

describe("Marcas y seguimiento por correlación normalizada", () => {
  it("reconoce puntos y cruces de ambas polaridades y ordena los toques", () => {
    for (const bg of [245, 15]) close(detectMarks(marks(skew, bg)), skew, 1);
    expect(detectMarks(marks(skew.slice(1)))).toBeNull();
    expect(orderCorners([skew[3], skew[1], skew[2], skew[0]])).toEqual(skew);
  });
  it("sigue los cuatro parches bajo traslación, cambio de luminosidad y perspectiva", () => {
    const patches = capturePatches(marks(skew), skew);
    const moved = shift(skew, 11, -7);
    close(trackPatches(marks(moved, 170), patches, skew), moved);
    const warped: Quad = [
      { x: 49, y: 37 },
      { x: 269, y: 59 },
      { x: 287, y: 211 },
      { x: 26, y: 188 },
    ];
    close(trackPatches(marks(warped), patches, skew), warped);
    expect(
      consistentMotion(skew, [{ x: 119, y: 102 }, skew[1], skew[2], skew[3]]),
    ).toBe(false);
  });
  it("rastrea una imagen completa deformada por perspectiva y descarta un parche intruso", () => {
    const source = marks(skew);
    const patches = capturePatches(source, skew);
    const warped: Quad = [
      { x: 60, y: 30 },
      { x: 259, y: 46 },
      { x: 285, y: 211 },
      { x: 36, y: 196 },
    ];
    const inverse = computeHomography(warped, skew);
    const frame = blank(238);
    for (let i = 0; i < frame.data.length; i++) {
      const p = project(inverse, {
        x: i % frame.width,
        y: Math.floor(i / frame.width),
      });
      const x = Math.round(p.x),
        y = Math.round(p.y);
      if (x >= 0 && x < frame.width && y >= 0 && y < frame.height)
        frame.data[i] = source.data[y * frame.width + x];
    }
    close(trackPatches(frame, patches, skew), warped, 1.5);
    const stray = marks([{ x: 64, y: 43 }, ...skew.slice(1)]);
    expect(trackPatches(stray, patches, skew)).toBeNull();
  });
  it("tolera una marca oculta, recupera los parches y avisa si faltan detalles", () => {
    const tracker = new WebSurfaceTracker("marks");
    const pose = tracker.anchor(marks(skew), skew);
    expect(pose.status).toBe("anchored");
    expect(tracker.update(marks(skew.slice(0, 3)))).toEqual({
      status: "anchored",
      quad: skew,
    });
    expect(tracker.update(marks(shift(skew, 9, -3))).status).toBe("anchored");
    expect(tracker.anchor(blank(200), skew).status).toBe("untextured");
  });
  it.each([true, false])(
    "recupera las marcas fuera de la ventana local (manual %s)",
    (manual) => {
      const tracker = new WebSurfaceTracker("marks");
      const small = shift(rectangle(150, 120), 34, 43);
      if (manual) tracker.anchor(marks(small), small);
      else tracker.update(marks(small));
      expect(tracker.update(marks(small)).status).toBe("anchored");
      const moved = shift(small, 71, 20);
      const frame = marks(moved);
      for (let i = 0; i < 12; i++) tracker.update(frame);
      close(tracker.update(frame).quad, moved, 1);
    },
  );
});

describe("Enfoque y oclusión durante el calco", () => {
  it.each(["marks", "paper"] as const)(
    "retiene exactamente la última posición durante el desenfoque en %s",
    (mode) => {
      const tracker = new WebSurfaceTracker(mode);
      const render = mode === "paper" ? paper : marks;
      const start = tracker.anchor(render(skew), skew);
      const shifted = shift(skew, 3, -2);
      let blurred = render(shifted);
      for (let i = 0; i < 8; i++) blurred = blur(blurred);
      for (let i = 0; i < 7; i++) {
        const result = tracker.update(blurred);
        expect(result.status).toBe("holding");
        expect(result.quad).toBe(start.quad);
      }
      const sharp = render(shifted);
      for (let i = 0; i < 5; i++) tracker.update(sharp);
      close(tracker.update(sharp).quad, shifted, 1.5);
    },
  );
  it.each(["marks", "paper"] as const)(
    "una esquina tapada y un pequeño error persistente no desplazan %s",
    (mode) => {
      const tracker = new WebSurfaceTracker(mode);
      const render = mode === "paper" ? paper : marks;
      const start = tracker.anchor(render(skew), skew);
      const covered = render(shift(skew, 2, -1));
      for (let y = 0; y < 77; y++)
        covered.data.fill(124, y * 320, y * 320 + 94);
      for (let i = 0; i < 16; i++)
        expect(tracker.update(covered).quad).toBe(start.quad);
      const moved = shift(skew, 8, 2);
      for (let i = 0; i < 5; i++) tracker.update(render(moved));
      close(tracker.update(render(moved)).quad, moved, 1.5);
    },
  );
  it("dos marcas solas no bastan para cambiar el encuadre", () => {
    const tracker = new WebSurfaceTracker("marks");
    const start = tracker.anchor(marks(skew), skew);
    const partial = marks(shift(skew, 6, -3).slice(0, 2));
    for (let i = 0; i < 10; i++)
      expect(tracker.update(partial).quad).toBe(start.quad);
  });
});

describe("Calco por pasos", () => {
  it("al cambiar 1…9 solo cambia la imagen y se conservan ambos planos", () => {
    const frames = Array.from({ length: 9 }, (_, i) => "paso-" + (i + 1));
    const source = { frames, step: 4 };
    const settings = {
      position: { x: -0.14, y: 0.26, zoom: 1.55 },
      angle: 37,
      flipped: true,
      opacity: 63,
      projection: projectPlane(skew, 1.3, { width: 320, height: 240 }).style,
    };
    const render = (step: number) =>
      renderToStaticMarkup(
        createElement(TraceArtwork, {
          ...settings,
          source: selectTraceStep(source, step),
        }),
      );
    const before = render(4);
    expect(before).toContain("matrix3d(");
    expect(before).toContain("rotate(37deg) scaleX(-1)");
    expect(before).toContain("opacity:0.63");
    for (let i = 1; i <= 9; i++)
      expect(render(i)).toBe(before.replaceAll("paso-4", "paso-" + i));
    expect(source.step).toBe(4);
    expect(selectTraceStep(source, 10)).toBe(source);
  });
  it("una foto no tiene navegación de pasos", () => {
    const source = { frames: ["foto"], step: 1 };
    expect(
      renderToStaticMarkup(
        createElement(TraceSteps, {
          source,
          setStep: () => {},
          compact: false,
        }),
      ),
    ).toBe("");
    expect(selectTraceStep(source, 2)).toBe(source);
  });
});

describe("Referencia y relocalización", () => {
  it.each(["paper", "marks"] as const)(
    "recupera la orientación original con ruido, sombra, perspectiva y trazos en %s",
    (mode) => {
      const render = scene(mode),
        tracker = new WebSurfaceTracker(mode);
      const anchor = render(original);
      tracker.update(anchor);
      const first = tracker.update(anchor);
      expect(first.status).toBe("anchored");
      close(first.quad, original, 2);
      // El búfer de entrada se puede reutilizar en el fotograma siguiente.
      anchor.data.fill(0);
      for (let i = 1; i <= 5; i++) {
        const q = shift(original, 3 * i, -i);
        const result = tracker.update(render(q, i * 3, i < 3 ? 1 : 2));
        expect(result.status).toBe("anchored");
        close(result.quad, q, 5);
      }
      const jump = shift(original, 81, -22);
      for (let i = 0; i < 3; i++) tracker.update(render(jump, 16));
      close(tracker.update(render(jump, 18)).quad, jump, 3);
      const absent = scene(mode, 541)(original, 12);
      for (let i = 0; i < 9; i++) {
        const lost = tracker.update(i < 4 ? blank(93) : absent);
        if (i < 3) expect(lost.status).toBe("holding");
        else expect(lost).toEqual({ status: "searching", quad: null });
      }
      // Más de 120 grados: la primera esquina aparece abajo a la derecha.
      const rotated: Quad = [
        { x: 243, y: 127 },
        { x: 137, y: 203 },
        { x: 71, y: 112 },
        { x: 171, y: 39 },
      ];
      const tilted: Quad = [
        { x: 35, y: 52 },
        { x: 266, y: 20 },
        { x: 272, y: 193 },
        { x: 84, y: 222 },
      ];
      const small: Quad = [
        { x: 205, y: 151 },
        { x: 115, y: 163 },
        { x: 109, y: 80 },
        { x: 190, y: 71 },
      ];
      for (const q of [rotated, tilted, small, original]) {
        for (let i = 0; i < 5; i++) tracker.update(blank(128));
        const target = render(q, 22, q === rotated ? 2 : 0);
        expect(tracker.update(target).quad).toBeNull();
        const result = tracker.update(target);
        expect(result.status).toBe("anchored");
        close(result.quad, q, 3);
      }
    },
  );
});

describe("Ambigüedad y pérdida del anclaje", () => {
  const q = shift(rectangle(140, 106), 90, 67);
  function crosses(withDot: boolean) {
    const f = blank(235);
    for (const p of q)
      for (let y = -6; y <= 6; y++)
        for (let x = -6; x <= 6; x++) {
          if (Math.min(Math.abs(x), Math.abs(y)) < 2)
            f.data[(p.y + y) * 320 + p.x + x] = 15;
        }
    if (withDot)
      for (let y = 0; y < 6; y++)
        f.data.fill(
          15,
          (q[0].y + y) * 320 + q[0].x - 23,
          (q[0].y + y) * 320 + q[0].x - 17,
        );
    return f;
  }
  it.each([true, false])(
    "distingue la orientación fiable de la aproximada con cuatro cruces (punto adicional %s)",
    (dot) => {
      const tracker = new WebSurfaceTracker("marks");
      const start = crosses(dot);
      tracker.anchor(start, q);
      for (let i = 0; i < 6; i++) tracker.update(blank(80));
      const turn = { ...start, data: start.data.slice().reverse() };
      for (let i = 0; i < 3; i++) tracker.update(turn);
      const result = tracker.update(turn);
      if (dot) {
        expect(result.status).toBe("anchored");
        close(
          result.quad,
          q.map((p) => ({ x: 320 - p.x, y: 240 - p.y })) as Quad,
          2,
        );
        expect(result.uncertain).toBeFalsy();
        expect(tracker.turnAround()).toBeNull();
      } else {
        expect(result.uncertain).toBe(true);
        close(result.quad, q, 2);
      }
    },
  );
});

describe("Recuperación de una hoja sin textura", () => {
  const q = shift(rectangle(194, 120), 60, 58);
  const start = paper(q);
  function lose() {
    const tracker = new WebSurfaceTracker("paper");
    tracker.update(start);
    expect(tracker.update(start).status).toBe("anchored");
    for (let i = 0; i < 4; i++) tracker.update(blank(80));
    return tracker;
  }
  it("descarta la pose anterior al cambiar de lente y conserva la referencia de la hoja", () => {
    const tracker = new WebSurfaceTracker("paper");
    tracker.anchor(start, q);
    expect(tracker.changeLens()).toBe(true);
    expect(tracker.update(blank(80)).quad).toBeNull();
    const moved = shift(q, 25, -12);
    tracker.update(paper(moved));
    close(tracker.update(paper(moved)).quad, moved, 2);
    const fixed = new WebSurfaceTracker("marks");
    fixed.anchor(blank(80), q);
    expect(fixed.changeLens()).toBe(false);
    expect(fixed.update(blank(80)).quad).toBeNull();
  });
  it("exige dos detecciones, conserva la orientación más cercana y recuerda la corrección", () => {
    const tracker = lose();
    const moved = shift(q, 25, -12);
    const frame = paper(moved);
    expect(tracker.update(frame).quad).toBeNull();
    const recovered = tracker.update(frame);
    expect(recovered.uncertain).toBe(true);
    close(recovered.quad, moved, 2);
    const opposite: Quad = [moved[2], moved[3], moved[0], moved[1]];
    close(tracker.turnAround(), opposite, 2);
    close(tracker.update(frame).quad, opposite, 2);
    for (let i = 0; i < 6; i++) tracker.update(blank(102));
    tracker.update(frame);
    close(tracker.update(frame).quad, opposite, 2);
    tracker.reset();
    expect(tracker.turnAround()).toBeNull();
  });
  it("no proyecta si faltan esquinas o ha caducado el recuerdo", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(20);
    try {
      const tracker = lose();
      for (let i = 0; i < 4; i++)
        expect(tracker.update(paper(shift(q, -115, 0))).quad).toBeNull();
      clock.mockReturnValue(4021);
      for (let i = 0; i < 3; i++) expect(tracker.update(start).quad).toBeNull();
    } finally {
      clock.mockRestore();
    }
  });
  it("prolonga la espera solo si la escena apenas cambia y con límite", () => {
    const tracker = new WebSurfaceTracker("marks");
    const initial = marks(q);
    tracker.anchor(initial, q);
    const covered = marks(q.slice(0, 1));
    for (let i = 0; i < 8; i++)
      expect(tracker.update(covered).status).toBe("holding");
    expect(tracker.update(blank(30)).status).toBe("searching");
    tracker.anchor(initial, q);
    for (let i = 0; i < 12; i++) tracker.update(covered);
    expect(tracker.update(covered).quad).toBeNull();
  });
});
