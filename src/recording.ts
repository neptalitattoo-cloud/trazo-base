import type { Size } from "./crop";

const formats = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

export const unsupported =
  "Este navegador no permite grabar vídeo en MP4 ni en WebM.";
const failed =
  "No se pudo grabar el vídeo. Comprueba la cámara e inténtalo de nuevo.";

export function elapsed(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export const recordingRate = 24;
export const recordingBitrate = 1_500_000;
export function recordingSize(width: number, height: number): Size {
  const scale = Math.min(
    1,
    1280 / Math.max(width, height),
    720 / Math.min(width, height),
  );
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

// El lienzo nunca se monta en el DOM. Su única fuente es el vídeo de la
// cámara, incluso cuando otra lente reemplaza srcObject o se tapa la vista.
function captureCamera(video: HTMLVideoElement) {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return;
  let stream: MediaStream | undefined;
  let request = 0;
  const release = () => {
    cancelAnimationFrame(request);
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
  };
  try {
    const canvas = document.createElement("canvas");
    if (!canvas.captureStream) return;
    const { width, height } = recordingSize(
      video.videoWidth,
      video.videoHeight,
    );
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    const paint = () => {
      const { videoWidth: w, videoHeight: h } = video;
      if (video.readyState < 2 || !w || !h) return;
      // El codificador conserva sus dimensiones al girar el teléfono.
      // Si cambia la proporción, encaja el fotograma entero sin estirarlo.
      const scale = Math.min(width / w, height / h);
      const dw = Math.round(w * scale),
        dh = Math.round(h * scale);
      if (dw !== width || dh !== height) ctx.fillRect(0, 0, width, height);
      ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
    };
    stream = canvas.captureStream(recordingRate);
    if (stream.getVideoTracks()[0]?.readyState !== "live") {
      release();
      return;
    }
    paint();
    let next = 0;
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (now < next) return;
      next =
        (next && now - next < 1000 / recordingRate ? next : now) +
        1000 / recordingRate;
      try {
        paint();
      } catch {
        // Durante el cambio de lente puede faltar un fotograma decodificado.
      }
    };
    const resume = () => {
      next = 0;
      request = requestAnimationFrame(tick);
    };
    const pause = () => cancelAnimationFrame(request);
    return { stream, resume, pause, release };
  } catch {
    release();
    return;
  }
}

export type Recording = {
  stop(): void;
  dispose(): void;
  pause(): boolean;
  resume(): boolean;
  seconds(): number;
  readonly canvas: boolean;
  readonly warning: string;
};

export function recordCamera(
  camera: MediaStream | null,
  finish: (result: File | string) => void,
  video?: HTMLVideoElement,
): Recording | string {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported)
    return unsupported;
  const tracks = camera
    ?.getVideoTracks()
    .filter((t) => t.readyState === "live");
  if (
    !tracks?.length ||
    (video && (!video.videoWidth || !video.videoHeight || video.readyState < 2))
  )
    return "Espera a que se abra la cámara y vuelve a intentarlo.";

  const capture = video && captureCamera(video);
  if (capture) {
    const recording = encode(capture.stream, finish, capture);
    if (typeof recording !== "string") return recording;
    capture.release();
  }
  // No se para ni se clona la pista del visor. Tampoco se incluye el audio.
  return encode(new MediaStream(tracks), finish);
}

function encode(
  stream: MediaStream,
  finish: (result: File | string) => void,
  capture?: ReturnType<typeof captureCamera>,
): Recording | string {
  let error = unsupported;
  for (const mimeType of formats) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    const chunks: Blob[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: recordingBitrate,
      });
    } catch {
      error = failed;
      continue;
    }
    const detach = () => {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
    };
    let interrupted = false,
      stopping = false;
    function complete() {
      if (!recorder.onstop) return;
      detach();
      capture?.release();
      if (!chunks.length)
        return finish(
          interrupted
            ? failed
            : "El vídeo está vacío. Vuelve a grabar unos segundos.",
        );
      const type = (chunks[0].type || recorder.mimeType || mimeType)
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (type !== "video/mp4" && type !== "video/webm") return finish(failed);
      const name = "trazos-" + Date.now() + "." + type.slice(6);
      finish(new File(chunks, name, { type }));
    }
    function stop() {
      if (stopping || recorder.state === "inactive") return;
      stopping = true;
      capture?.pause();
      try {
        recorder.stop();
      } catch {
        interrupted = true;
        complete();
      }
    }
    function dispose() {
      detach();
      stop();
      capture?.release();
      chunks.length = 0;
    }
    try {
      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recorder.onstop = complete;
      // Tras un error el navegador aún puede entregar el último fragmento
      // antes de "stop". No desconectar los eventos ni vaciar los anteriores.
      recorder.onerror = () => {
        interrupted = true;
        stop();
      };
      recorder.start(1000);
    } catch {
      detach();
      stop();
      error = failed;
      continue;
    }

    capture?.resume();
    let since = performance.now(),
      total = 0,
      paused = false,
      warning = "";
    // Una sola instancia y una sola secuencia de fragmentos, también en Safari.
    // No se fuerza requestData al pausar ni se concatenan archivos independientes.
    function pause() {
      if (paused || stopping || recorder.state !== "recording") return false;
      capture?.pause();
      try {
        if (
          typeof recorder.pause === "function" &&
          typeof recorder.resume === "function"
        )
          recorder.pause();
      } catch {
        // Algunos motores exponen ambos métodos pero rechazan la operación.
      }
      if ((recorder.state as RecordingState) !== "paused") {
        if (!capture) {
          warning =
            "No se puede pausar en este navegador. El vídeo sigue grabándose.";
          return false;
        }
        warning =
          "La imagen queda congelada. El vídeo puede incluir el tiempo de pausa.";
      }
      total += performance.now() - since;
      paused = true;
      return true;
    }
    function resume() {
      if (!paused || stopping) return false;
      try {
        if (recorder.state === "paused") recorder.resume();
      } catch {
        // Si sigue pausado se puede reintentar o guardar lo ya grabado.
      }
      if (recorder.state !== "recording") {
        warning = "No se pudo reanudar. Vuelve a intentarlo o guarda el vídeo.";
        return false;
      }
      warning = "";
      since = performance.now();
      paused = false;
      capture?.resume();
      return true;
    }
    return {
      stop,
      dispose,
      pause,
      resume,
      canvas: !!capture,
      get warning() {
        return warning;
      },
      seconds: () =>
        Math.floor((total + (paused ? 0 : performance.now() - since)) / 1000),
    };
  }
  return error;
}

export function canShareVideo(file: File) {
  try {
    return !!navigator.share && !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}
