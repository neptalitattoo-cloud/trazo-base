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

export type Recording = { stop(): void; dispose(): void };

// Solo el propietario de la cámara puede parar las pistas. El grabador comparte
// la pista de vídeo original, sin capturar el DOM, la pantalla ni el canvas de AR.
export function recordCamera(
  camera: MediaStream | null,
  finish: (result: File | string) => void,
): Recording | string {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported)
    return unsupported;
  const tracks = camera
    ?.getVideoTracks()
    .filter((t) => t.readyState === "live");
  if (!tracks?.length)
    return "Espera a que se abra la cámara y vuelve a intentarlo.";
  const stream = new MediaStream(tracks);
  let error = unsupported;
  for (const mimeType of formats) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    const chunks: Blob[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType });
    } catch {
      error = failed;
      continue;
    }
    const detach = () => {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
    };
    function stop() {
      if (recorder.state === "inactive") return;
      try {
        recorder.stop();
      } catch {
        const notify = !!recorder.onstop;
        detach();
        if (notify) finish(failed);
      }
    }
    function dispose() {
      detach();
      stop();
      chunks.length = 0;
    }
    try {
      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recorder.onerror = () => {
        dispose();
        finish(failed);
      };
      recorder.onstop = () => {
        detach();
        if (!chunks.length)
          return finish("El vídeo está vacío. Vuelve a grabar unos segundos.");
        const type = (chunks[0].type || recorder.mimeType || mimeType)
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (type !== "video/mp4" && type !== "video/webm")
          return finish(failed);
        const name = "trazos-" + Date.now() + "." + type.slice(6);
        finish(new File(chunks, name, { type }));
      };
      recorder.start(1000);
      return { stop, dispose };
    } catch {
      // Algunos navegadores anuncian un códec, pero no pueden iniciar el codificador.
      dispose();
      error = failed;
    }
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
