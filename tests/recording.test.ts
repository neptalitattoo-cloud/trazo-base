import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canShareVideo,
  elapsed,
  recordCamera,
  recordingSize,
  unsupported,
  type Recording,
} from "../src/recording";

const track = { kind: "video", readyState: "live", stop: vi.fn() };
const camera = {
  getVideoTracks: () => [track],
  getTracks: () => [track, { kind: "audio" }],
} as unknown as MediaStream;
class Stream {
  constructor(public tracks: unknown[]) {}
}
class Recorder {
  static isTypeSupported = vi.fn((type: string) => type.startsWith("video/"));
  static current: Recorder;
  ondataavailable: null | ((event: { data: Blob }) => void) = null;
  onstop: null | (() => void) = null;
  onerror: null | (() => void) = null;
  state = "inactive";
  mimeType: string;
  constructor(
    public stream: Stream,
    public options: { mimeType: string; videoBitsPerSecond: number },
  ) {
    Recorder.current = this;
    this.mimeType = options.mimeType;
  }
  start() {
    this.state = "recording";
  }
  pause = vi.fn(() => {
    this.state = "paused";
  });
  resume = vi.fn(() => {
    this.state = "recording";
  });
  stop = vi.fn(() => {
    this.state = "inactive";
  });
  data(bytes: string, type = this.mimeType) {
    this.ondataavailable?.({ data: new Blob([bytes], { type }) });
  }
}

beforeEach(() => {
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal("MediaStream", Stream);
  Recorder.isTypeSupported.mockReset();
});
afterEach(() => {
  expect(track.stop).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Grabación de la cámara", () => {
  it.each([
    ["video/", "video/mp4;codecs=avc1.42E01E", "mp4"],
    ["video/mp4", "video/mp4", "mp4"],
    ["video/webm;codecs=", "video/webm;codecs=vp9", "webm"],
    ["video/webm;codecs=vp8", "video/webm;codecs=vp8", "webm"],
    ["video/webm", "video/webm", "webm"],
  ])(
    "negocia %s, conserva la cámara y espera al último fragmento",
    async (available, format, ext) => {
      Recorder.isTypeSupported.mockImplementation((t) =>
        available.endsWith("/") || available.endsWith("=")
          ? t.startsWith(available)
          : t === available,
      );
      const finish = vi.fn();
      const recording = recordCamera(camera, finish) as Recording;
      const r = Recorder.current;
      expect(r.mimeType).toBe(format);
      expect(r.stream.tracks).toEqual([track]);
      r.data("");
      r.data("abc");
      recording.stop();
      expect(finish).not.toHaveBeenCalled();
      r.data("def");
      r.onstop?.();
      const file = finish.mock.calls[0][0] as File;
      expect(file.type).toBe("video/" + ext);
      expect(file.name.endsWith("." + ext)).toBe(true);
      expect(await file.text()).toBe("abcdef");
    },
  );
  it("usa el formato real del vídeo cuando difiere del solicitado", () => {
    const finish = vi.fn();
    recordCamera(camera, finish);
    Recorder.current.data("abc", "video/webm;codecs=vp8");
    Recorder.current.onstop?.();
    expect(finish.mock.calls[0][0].name).toMatch(/\.webm$/);
  });
  it("al salir descarta los eventos pendientes y solo detiene el grabador", () => {
    const finish = vi.fn();
    const recording = recordCamera(camera, finish) as Recording;
    recording.dispose();
    recording.dispose();
    const r = Recorder.current;
    r.data("abc");
    r.onstop?.();
    expect(finish).not.toHaveBeenCalled();
    expect(r.stop).toHaveBeenCalledTimes(1);
  });
  it("avisa si faltan el grabador, los formatos o la cámara", () => {
    expect(recordCamera(null, vi.fn())).toMatch(/cámara/);
    Recorder.isTypeSupported.mockReturnValue(false);
    expect(recordCamera(camera, vi.fn())).toBe(unsupported);
    vi.stubGlobal("MediaRecorder", undefined);
    expect(recordCamera(camera, vi.fn())).toBe(unsupported);
  });
  it("informa de una grabación vacía o un fallo y no abre una segunda vista previa", () => {
    const finish = vi.fn();
    recordCamera(camera, finish);
    Recorder.current.onstop?.();
    expect(finish).toHaveBeenCalledWith(expect.stringContaining("vacío"));
    recordCamera(camera, finish);
    Recorder.current.onerror?.();
    Recorder.current.onstop?.();
    expect(finish).toHaveBeenCalledTimes(2);
    expect(finish).toHaveBeenLastCalledWith(
      expect.stringContaining("No se pudo"),
    );
  });
  it("comprueba si se puede compartir el archivo y da formato al tiempo", () => {
    const file = new File(["x"], "video.mp4", { type: "video/mp4" });
    vi.stubGlobal("navigator", {
      share: vi.fn(),
      canShare: ({ files }: { files: File[] }) => files[0] === file,
    });
    expect(canShareVideo(file)).toBe(true);
    vi.stubGlobal("navigator", { share: vi.fn() });
    expect(canShareVideo(file)).toBe(false);
    expect(elapsed(9)).toBe("00:09");
    expect(elapsed(125)).toBe("02:05");
  });
});

it("conserva los fragmentos anteriores al error y espera al último", async () => {
  const finish = vi.fn();
  recordCamera(camera, finish);
  const r = Recorder.current;
  r.data("primero");
  r.onerror?.();
  expect(finish).not.toHaveBeenCalled();
  r.data("último");
  r.onstop?.();
  expect(finish).toHaveBeenCalledTimes(1);
  expect(await finish.mock.calls[0][0].text()).toBe("primeroúltimo");
});

it("recupera lo grabado si falla la orden de detener", async () => {
  const finish = vi.fn();
  const recording = recordCamera(camera, finish) as Recording;
  const r = Recorder.current;
  r.data("vídeo");
  r.stop.mockImplementation(() => {
    throw new Error("cámara desconectada");
  });
  recording.stop();
  r.onstop?.();
  expect(finish).toHaveBeenCalledTimes(1);
  expect(await finish.mock.calls[0][0].text()).toBe("vídeo");
});

function cameraCanvas() {
  const video = {
    videoWidth: 1080,
    videoHeight: 1920,
    readyState: 4,
  } as HTMLVideoElement;
  const canvasTrack = { readyState: "live", stop: vi.fn() };
  const ctx = { drawImage: vi.fn(), fillRect: vi.fn() };
  const stream = {
    getVideoTracks: () => [canvasTrack],
    getTracks: () => [canvasTrack],
  };
  const canvas = {
    width: 0,
    height: 0,
    captureStream: vi.fn(() => stream),
    getContext: () => ctx,
  };
  vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });
  let pending: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    pending = cb;
    return 42;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    pending = undefined;
  });
  return {
    video,
    canvas,
    ctx,
    canvasTrack,
    frame: (now: number) => pending?.(now),
  };
}

describe("Grabación ligera y pausas", () => {
  it.each([
    [1080, 1920, 720, 1280],
    [1920, 1080, 1280, 720],
    [1440, 1080, 960, 720],
    [400, 360, 400, 360],
    [2160, 3840, 720, 1280],
    [1920, 1920, 720, 720],
  ])(
    "conserva la orientación y proporción de %i × %i",
    (w, h, width, height) => {
      expect(recordingSize(w, h)).toEqual({ width, height });
    },
  );
  it("solo dibuja el vídeo, limita los fps y encaja un giro sin recortar ni estirar", () => {
    const { video, ctx, canvas, frame, canvasTrack } = cameraCanvas();
    const recording = recordCamera(camera, vi.fn(), video) as Recording;
    expect(recording.canvas).toBe(true);
    expect(canvas).toMatchObject({ width: 720, height: 1280 });
    expect(canvas.captureStream).toHaveBeenCalledWith(24);
    expect(Recorder.current.options.videoBitsPerSecond).toBe(1_500_000);
    for (let i = 0; i < 60; i++) frame((1000 * i) / 60);
    expect(ctx.drawImage.mock.calls.length).toBeGreaterThanOrEqual(24);
    expect(ctx.drawImage.mock.calls.length).toBeLessThanOrEqual(26);
    for (const args of ctx.drawImage.mock.calls) {
      expect(args[0]).toBe(video);
      expect(args.slice(1)).toEqual([0, 0, 720, 1280]);
    }
    Object.assign(video, { videoWidth: 1920, videoHeight: 1080 });
    frame(1100);
    expect(ctx.drawImage).toHaveBeenLastCalledWith(video, 0, 437.5, 720, 405);
    recording.dispose();
    expect(canvasTrack.stop).toHaveBeenCalledOnce();
  });
  it("suma los tramos activos y entrega todos los fragmentos en un archivo al detener en pausa", async () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { video, frame, ctx, canvasTrack } = cameraCanvas();
    const done = vi.fn();
    const recording = recordCamera(camera, done, video) as Recording;
    const r = Recorder.current;
    now = 1700;
    r.data("abc");
    expect(recording.pause()).toBe(true);
    expect(recording.pause()).toBe(false);
    now = 11900;
    frame(now);
    expect(ctx.drawImage).toHaveBeenCalledOnce();
    expect(recording.seconds()).toBe(1);
    expect(recording.resume()).toBe(true);
    expect(recording.resume()).toBe(false);
    now = 12300;
    frame(now);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    expect(recording.seconds()).toBe(2);
    recording.pause();
    recording.stop();
    r.data("def");
    r.onstop?.();
    expect(done).toHaveBeenCalledOnce();
    expect(await done.mock.calls[0][0].text()).toBe("abcdef");
    expect(canvasTrack.stop).toHaveBeenCalledOnce();
    expect(r.pause).toHaveBeenCalledTimes(2);
    expect(r.resume).toHaveBeenCalledOnce();
  });
  it("congela el lienzo sin reiniciar el archivo cuando el navegador rechaza la pausa", () => {
    const { video, frame, ctx } = cameraCanvas();
    const recording = recordCamera(camera, vi.fn(), video) as Recording;
    Recorder.current.pause.mockImplementation(() => {
      throw Error();
    });
    expect(recording.pause()).toBe(true);
    expect(recording.warning).toMatch(/congelada/);
    frame(3000);
    expect(ctx.drawImage).toHaveBeenCalledOnce();
    expect(recording.resume()).toBe(true);
    frame(6000);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    expect(Recorder.current.resume).not.toHaveBeenCalled();
    recording.dispose();
  });
  it("mantiene la pausa si falla reanudar y admite reintentar", () => {
    const { video, frame, ctx } = cameraCanvas();
    const recording = recordCamera(camera, vi.fn(), video) as Recording;
    recording.pause();
    Recorder.current.resume.mockImplementationOnce(() => {
      throw Error();
    });
    expect(recording.resume()).toBe(false);
    frame(2000);
    expect(ctx.drawImage).toHaveBeenCalledOnce();
    expect(recording.warning).toMatch(/reanudar/);
    expect(recording.resume()).toBe(true);
    recording.dispose();
  });
  it("libera el lienzo sin seguir pintando si el grabador solo acepta la cámara", () => {
    const { video, frame, ctx, canvasTrack } = cameraCanvas();
    class DirectRecorder extends Recorder {
      constructor(stream: Stream, options: Recorder["options"]) {
        if (stream.tracks?.[0] !== track) throw Error();
        super(stream, options);
      }
    }
    vi.stubGlobal("MediaRecorder", DirectRecorder);
    const recording = recordCamera(camera, vi.fn(), video) as Recording;
    expect(recording.canvas).toBe(false);
    expect(Recorder.current.stream.tracks).toEqual([track]);
    expect(canvasTrack.stop).toHaveBeenCalledOnce();
    frame(100);
    frame(200);
    expect(ctx.drawImage).toHaveBeenCalledOnce();
    recording.dispose();
  });
  it("usa solo la pista de cámara si falla captureStream y no finge pausar la pista", () => {
    const { video, canvas } = cameraCanvas();
    canvas.captureStream.mockImplementation(() => {
      throw Error();
    });
    const recording = recordCamera(camera, vi.fn(), video) as Recording;
    expect(recording.canvas).toBe(false);
    expect(Recorder.current.stream.tracks).toEqual([track]);
    Object.assign(Recorder.current, { pause: undefined });
    expect(recording.pause()).toBe(false);
    expect(recording.warning).toContain("sigue grabándose");
    recording.dispose();
  });
});
