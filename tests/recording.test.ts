import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canShareVideo,
  elapsed,
  recordCamera,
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
    options: { mimeType: string },
  ) {
    Recorder.current = this;
    this.mimeType = options.mimeType;
  }
  start() {
    this.state = "recording";
  }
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
