import { useEffect, useRef, useState } from "react";

// Al cambiar de aplicación se libera la cámara y el bloqueo de suspensión.
// Volver a primer plano crea una sesión nueva, incluso al volver desde la caché.
function useVisible(interrupt: () => void) {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const hide = () => {
      interrupt();
      setVisible(false);
    };
    const sync = () => (document.hidden ? hide() : setVisible(true));
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", sync);
    };
  }, [interrupt]);
  return visible;
}

export const cameraConstraints = {
  video: {
    facingMode: { ideal: "environment" },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  },
};

export function cameraError(error: unknown) {
  const name =
    error && typeof error === "object" && "name" in error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return "Falta el permiso de cámara. En Safari para iPhone, abre el menú de la página, entra en Ajustes del sitio web y permite el acceso a la cámara.";
    case "NotReadableError":
    case "AbortError":
    case "TrackStartError":
      return "La cámara puede estar en uso. Cierra las otras aplicaciones que la estén usando y vuelve a intentarlo.";
    default:
      return "No hay una cámara disponible. Comprueba la conexión o prueba con otro navegador.";
  }
}

type ZoomCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
};
type ZoomSettings = MediaTrackSettings & { zoom?: number };

export async function nativeZoom(track: MediaStreamTrack, zoom: number) {
  const current = () => {
    try {
      return (track.getSettings?.() as ZoomSettings | undefined)?.zoom;
    } catch {
      return undefined;
    }
  };
  try {
    const limits = (track.getCapabilities?.() as ZoomCapabilities | undefined)
      ?.zoom;
    if (!limits) return 1;
    const target = Math.min(limits.max, Math.max(limits.min, zoom));
    if (current() === target) return target;
    await track.applyConstraints({
      advanced: [{ zoom: target } as MediaTrackConstraintSet],
    });
    // Los navegadores pueden ignorar restricciones avanzadas sin rechazarlas.
    return current() ?? target;
  } catch {
    return current() ?? 1;
  }
}

export function useTracingDevices(
  camera: boolean,
  zoom: number,
  interrupt: () => void,
) {
  const video = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [applied, setApplied] = useState(1);
  const visible = useVisible(interrupt);
  // Al pulsar 2x y 1x enseguida, espera a que se aplique el primer cambio
  // antes de comprobar el valor que tiene la pista.
  const zoomQueue = useRef(Promise.resolve());
  useEffect(() => {
    if (!track) return;
    let active = true;
    zoomQueue.current = zoomQueue.current.then(async () => {
      if (!active) return;
      const value = await nativeZoom(track, zoom);
      if (active) setApplied(value);
    });
    return () => {
      active = false;
    };
  }, [track, zoom]);
  useEffect(() => {
    if (!visible || !navigator.wakeLock) return;
    let active = true;
    let lock: WakeLockSentinel | undefined;
    async function wake() {
      try {
        lock = await navigator.wakeLock.request("screen");
        if (!active) await lock.release();
      } catch {
        // El modo de ahorro de batería puede impedir mantener la pantalla encendida.
      }
    }
    void wake();
    return () => {
      active = false;
      void lock?.release().catch(() => {});
    };
  }, [visible]);

  useEffect(() => {
    setUnavailable("");
    setTrack(undefined);
    setApplied(1);
    const player = video.current;
    if (!visible || !camera || !player) return;
    let active = true;
    let stream: MediaStream | undefined;
    const stop = () => {
      player.removeEventListener("error", failed);
      stream?.getTracks().forEach((track) => {
        track.removeEventListener("ended", failed);
        track.stop();
      });
      stream = undefined;
      player.srcObject = null;
    };
    function failed(error: unknown) {
      if (active) {
        active = false;
        interrupt();
        stop();
        setUnavailable(cameraError(error));
      }
    }
    const start = async () => {
      try {
        const feed =
          await navigator.mediaDevices.getUserMedia(cameraConstraints);
        // El permiso puede llegar cuando el usuario ya ha cambiado de modo.
        if (!active) {
          feed.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = feed;
        stream
          .getTracks()
          .forEach((track) => track.addEventListener("ended", failed));
        const videos = stream.getVideoTracks?.();
        if (videos && (!videos.length || videos[0].readyState === "ended")) {
          failed(undefined);
          return;
        }
        setTrack(videos?.[0]);
        player.addEventListener("error", failed);
        player.srcObject = stream;
        await player.play();
      } catch (error) {
        failed(error);
      }
    };
    void start();
    return () => {
      active = false;
      stop();
    };
  }, [camera, visible, attempt, interrupt]);
  return {
    video,
    unavailable: camera ? unavailable : "",
    retry: () => setAttempt((n) => n + 1),
    digitalZoom: Math.max(1, zoom / applied),
  };
}

export function useFullScreen() {
  const workspace = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const node = workspace.current;
    const sync = () => setExpanded(document.fullscreenElement === node);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      if (node && document.fullscreenElement === node)
        void document.exitFullscreen().catch(() => {});
    };
  }, []);
  async function toggle() {
    setExpanded(!expanded);
    try {
      if (!expanded) await workspace.current?.requestFullscreen?.();
      else if (document.fullscreenElement === workspace.current)
        await document.exitFullscreen();
    } catch {
      // Si el navegador no lo admite, la vista sin controles ocupa el área disponible.
    }
  }
  return { workspace, expanded, toggle };
}
