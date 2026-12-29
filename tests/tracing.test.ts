import { TraceAdjustments } from "../src/TraceAdjustments";
import { findLenses, lensType, supportsWideZoom } from "../src/lenses";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CompactHelp,
  DrawingView,
  Peek,
  TraceArtwork,
  TraceSteps,
  Unlock,
} from "../src/TraceControls";
import { traceTip } from "../src/catalog";
import {
  defaultFraming,
  nudge,
  loadProgress,
  referenceStyle,
  removePaper,
  resizeNotice,
  saveProgress,
} from "../src/tracing";
import {
  cameraConstraints,
  cameraError,
  nativeZoom,
} from "../src/useTracingDevices";
import { screenPlane } from "../src/useScreenPlane";

afterEach(() => vi.unstubAllGlobals());

const source = {
  frames: Array.from({ length: 9 }, (_, i) => "paso-" + i),
  step: 4,
  id: "plantilla-animal",
};
const adjusted = {
  step: 4,
  opacity: 64,
  zoom: 2,
  angle: -72,
  tilt: 12,
  flipped: true,
  position: { x: 0.21, y: -0.3, zoom: 1.4 },
  grid: true,
};

describe("Ajustes del calco", () => {
  it("guarda los ajustes y el paso por dibujo sin incluir imágenes", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: store.get.bind(store),
      setItem: store.set.bind(store),
    });
    saveProgress(source.id, adjusted);
    expect(loadProgress(source)).toEqual(adjusted);
    expect(loadProgress({ ...source, id: "foto-animal" })).toBeNull();
    expect([...store.values()][0]).not.toContain("paso-");
    expect(loadProgress({ ...source, frames: ["foto"] })).toBeNull();
  });
  it("ignora datos corruptos, fuera de rango o bloqueados", () => {
    const getItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem });
    getItem.mockReturnValue("{");
    expect(loadProgress(source)).toBeNull();
    for (const patch of [
      { step: 10 },
      { position: {} },
      { angle: 181 },
      { zoom: 0 },
      { opacity: -1 },
      { grid: 12 },
    ]) {
      getItem.mockReturnValue(JSON.stringify({ ...adjusted, ...patch }));
      expect(loadProgress(source)).toBeNull();
    }
    getItem.mockImplementation(() => {
      throw Error();
    });
    expect(loadProgress(source)).toBeNull();
    expect(() => saveProgress(source.id, adjusted)).not.toThrow();
  });
  it("restablece sin alterar la instantánea que usa Deshacer", () => {
    const before = structuredClone(adjusted);
    const reset = defaultFraming(true);
    expect(reset).toEqual({
      position: { x: 0, y: 0, zoom: 1 },
      opacity: 55,
      angle: 0,
      tilt: 0,
      zoom: 1,
      grid: false,
      flipped: false,
    });
    expect(defaultFraming(false).opacity).toBe(100);
    expect(adjusted).toEqual(before);
  });
  it("gira después de reflejar y admite ocultar por completo la plantilla", () => {
    const style = referenceStyle(adjusted.position, 12, true, 0);
    expect(style.opacity).toBe(0);
    expect(style.transform).toMatch(/rotate\(12deg\) scaleX\(-1\)$/);
  });
  it("conserva los píxeles, el centro y las coordenadas del gesto en pantalla completa", () => {
    const base = {
      width: 390,
      height: 400,
      roomWidth: 390,
      roomHeight: 844,
      left: 0,
      top: 140,
    };
    const full = { ...base, height: 844, top: 0 };
    const plane = screenPlane(base, full);
    expect(plane.style).toEqual({ width: 390, height: 400, left: 0, top: 140 });
    expect(plane.toPlane({ x: 0, y: 340 / 844 - 0.5 })).toEqual({ x: 0, y: 0 });
    const landscape = {
      width: 600,
      height: 390,
      roomWidth: 844,
      roomHeight: 390,
      left: 0,
      top: 0,
    };
    expect(screenPlane(base, landscape).style).toEqual({
      width: 390,
      height: 400,
      left: 105,
      top: -5,
    });
    expect(resizeNotice(base, landscape)).toBe(true);
    expect(resizeNotice(base, { ...base, height: 404 })).toBe(false);
  });
});

describe("Controles y guía", () => {
  it("mantiene anterior, indicador y siguiente en el control compacto sin puntos ni consejos", () => {
    const steps = (compact: boolean) =>
      renderToStaticMarkup(
        createElement(TraceSteps, { source, setStep: vi.fn(), compact }),
      );
    expect(steps(true)).toContain("Paso anterior");
    expect(steps(true)).toContain("Paso 4 / 9");
    expect(steps(true)).toContain("Paso siguiente");
    expect(steps(true)).not.toContain("Ir al paso");
    expect(steps(true)).not.toContain("step-tip");
    expect(steps(false)).toContain(traceTip(4));
    expect(traceTip(8, "Acuarela")).toMatch(/secar/);
    expect(new Set(source.frames.map((_, i) => traceTip(i + 1))).size).toBe(9);
  });
  it("explica cómo desbloquear y permite cambiar de lado", () => {
    const html = renderToStaticMarkup(
      createElement(Unlock, { unlock: vi.fn(), left: false, move: vi.fn() }),
    );
    expect(html).toContain("Mover a la izquierda");
    expect(html).toContain("barra espaciadora");
    expect(html).toContain('data-holding="false"');
    expect(
      renderToStaticMarkup(createElement(Peek, { set: vi.fn() })),
    ).toContain("Mantén pulsado para ver tu papel");
  });
  it("en pantalla completa solo ofrece acciones cuando hacen falta", () => {
    const help = (plane: boolean, uncertain: boolean) =>
      renderToStaticMarkup(
        createElement(CompactHelp, {
          surface: { plane: plane ? {} : null, uncertain } as ComponentProps<
            typeof CompactHelp
          >["surface"],
        }),
      );
    expect(help(true, false)).toBe("");
    expect(help(true, true)).toContain("Girar 180°");
    expect(help(false, false)).toContain("Enseña las cuatro esquinas");
    expect(help(false, false)).toContain("Recalibrar");
  });
  it("elimina el blanco sin desaturar la acuarela ni aclarar el lápiz", () => {
    const pixels = new Uint8ClampedArray([
      255, 255, 255, 255, 0, 0, 0, 255, 255, 128, 64, 255, 125, 125, 125, 255,
    ]);
    removePaper(pixels);
    expect(pixels[3]).toBe(0);
    expect([...pixels.slice(4, 8)]).toEqual([0, 0, 0, 255]);
    expect([...pixels.slice(8, 12)]).toEqual([255, 85, 0, 191]);
    expect([...pixels.slice(12)]).toEqual([0, 0, 0, 130]);
  });
  it("no mezcla las fotos ni los dibujos sin cámara", () => {
    const render = (camera: boolean, frames: string[]) =>
      renderToStaticMarkup(
        createElement(TraceArtwork, {
          ...adjusted,
          source: { frames, step: 1 },
          camera,
        }),
      );
    expect(render(true, ["foto"])).not.toContain("blend");
    expect(render(false, source.frames)).not.toContain("blend");
    expect(render(true, source.frames)).toContain("blend");
  });
});

describe("Cámara", () => {
  it("pide Full HD trasera como preferencia", () => {
    expect(cameraConstraints.video).toEqual({
      facingMode: { ideal: "environment" },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    });
  });
  it.each([
    ["NotAllowedError", "Safari"],
    ["NotReadableError", "en uso"],
    ["NotFoundError", "disponible"],
  ])("explica %s", (name, text) => {
    expect(cameraError({ name })).toContain(text);
  });
  it("aplica el zoom en la pista compartida y respeta su límite", async () => {
    const applyConstraints = vi.fn();
    const track = {
      getCapabilities: () => ({ zoom: { min: 1, max: 1.75 } }),
      applyConstraints,
    } as unknown as MediaStreamTrack;
    expect(await nativeZoom(track, 2)).toBe(1.75);
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ zoom: 1.75 }],
    });
    expect(await nativeZoom(track, 1)).toBe(1);
  });
  it("vuelve al zoom digital si se ignora, rechaza o no existe el zoom óptico", async () => {
    const track = {
      getCapabilities: () => ({ zoom: { min: 1, max: 3 } }),
      getSettings: () => ({ zoom: 1 }),
      applyConstraints: vi.fn(),
    };
    expect(await nativeZoom(track as unknown as MediaStreamTrack, 2)).toBe(1);
    track.applyConstraints.mockRejectedValue(new Error());
    expect(await nativeZoom(track as unknown as MediaStreamTrack, 2)).toBe(1);
    expect(await nativeZoom({} as MediaStreamTrack, 2)).toBe(1);
  });
});

describe("Ajustes de campo", () => {
  it.each([true, false])(
    "ofrece los mismos ajustes al ampliar con cámara = %s",
    (camera) => {
      const html = renderToStaticMarkup(
        createElement(TraceAdjustments, {
          framing: defaultFraming(camera),
          camera,
          expanded: true,
          anchored: false,
          fixed: true,
          setFixed: vi.fn(),
          adjust: vi.fn(),
          setPosition: vi.fn(),
          expand: vi.fn(),
          reset: vi.fn(),
        }),
      );
      for (const label of [
        "Opacidad",
        "Escala",
        "Girar",
        "Voltear",
        "0,5",
        "1x",
        "2x",
        "Ajustar posición",
      ])
        expect(html).toContain(label);
      expect(html.match(/aria-label="Mover [^"]+" disabled/g)).toHaveLength(4);
      expect(html.includes("Perspectiva")).toBe(camera);
      expect(html).not.toContain("Pantalla completa");
    },
  );
  it("mueve el dibujo medio punto porcentual dentro del plano sin cambiar su escala", () => {
    const start = { ...adjusted.position, x: 0, y: 0 };
    expect(nudge(start, -1, 0)).toEqual({ ...start, x: -0.005 });
    expect(nudge(start, 0, 1)).toEqual({ ...start, y: 0.005 });
    expect(nudge({ x: 0.9, y: 0, zoom: 1 }, 1, 0).x).toBe(0.9);
  });
  it("explica cómo recuperar la barra y cómo volver de Solo dibujo", () => {
    const html = renderToStaticMarkup(
      createElement(Unlock, {
        unlock: vi.fn(),
        move: vi.fn(),
        left: true,
        minimize: vi.fn(),
      }),
    );
    expect(html).toContain("Solo grabación");
    expect(html).toContain("Toca el fondo");
    const render = (solo: boolean) =>
      renderToStaticMarkup(
        createElement(DrawingView, { solo, toggle: vi.fn() }),
      );
    expect(render(false)).toContain("Solo dibujo");
    expect(render(true)).toContain("Volver a la cámara");
  });
  it("lee ajustes antiguos y guarda 0,5x con inclinación", () => {
    const getItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem });
    getItem.mockReturnValue(JSON.stringify({ ...adjusted, tilt: undefined }));
    expect(loadProgress(source)?.tilt).toBe(0);
    getItem.mockReturnValue(
      JSON.stringify({ ...adjusted, zoom: 0.5, tilt: -45 }),
    );
    expect(loadProgress(source)).toMatchObject({ zoom: 0.5, tilt: -45 });
    getItem.mockReturnValue(JSON.stringify({ ...adjusted, tilt: 46 }));
    expect(loadProgress(source)).toBeNull();
  });
});

describe("Cámara ultra gran angular", () => {
  it.each([
    "Back Ultra Wide Camera",
    "Ultra Wide",
    "Ultra gran angular",
    "Cámara trasera ultra gran angular",
    "Ultraweitwinkel",
    "Rückkamera 0,5×",
    "Back 0.5x",
  ])("reconoce %s", (label) => {
    expect(lensType(label)).toBe("wide");
  });
  it("distingue la cámara triple de una lente dedicada y descarta micrófonos y cámaras frontales", () => {
    expect(
      findLenses(
        [
          "Front Ultra Wide",
          "Back Triple Camera",
          "Back Camera",
          "Cámara trasera ultra gran angular",
        ].map((label, i) => ({
          label,
          kind: "videoinput",
          deviceId: String(i),
        })),
      ),
    ).toEqual({ wide: "3", virtual: "1", main: "2" });
    expect(
      findLenses([
        {
          label: "Back Ultra Wide Camera",
          kind: "audioinput",
          deviceId: "mic",
        },
      ]).wide,
    ).toBeUndefined();
    expect(lensType("Cámara frontal 0,5x")).toBeUndefined();
    expect(lensType("")).toBeUndefined();
  });
  it.each([0.5, 0.55, 0.6, 1])(
    "comprueba si el zoom unificado llega a %s y verifica la orden",
    async (min) => {
      const applyConstraints = vi.fn();
      const track = {
        getCapabilities: () => ({ zoom: { min, max: 5 } }),
        applyConstraints,
      } as unknown as MediaStreamTrack;
      expect(supportsWideZoom(track)).toBe(min <= 0.6);
      expect(await nativeZoom(track, 0.5)).toBe(min);
      expect(applyConstraints).toHaveBeenCalledWith({
        advanced: [{ zoom: min }],
      });
    },
  );
  it("no da por válido un 0,5x que el navegador ha ignorado", async () => {
    const track = {
      getCapabilities: () => ({ zoom: { min: 0.5, max: 4 } }),
      getSettings: () => ({ zoom: 1 }),
      applyConstraints: vi.fn(),
    } as unknown as MediaStreamTrack;
    expect(await nativeZoom(track, 0.5)).toBe(1);
    expect(supportsWideZoom({} as MediaStreamTrack)).toBe(false);
  });
});
