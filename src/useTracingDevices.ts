import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  findLenses,
  lensType,
  lockFocus,
  preferredLens,
  nativeZoom,
  supportsWideZoom,
  wideUnavailable,
} from "./lenses";
export { nativeZoom } from "./lenses";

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

type CameraSession = {
  select: (zoom: number) => void;
  focus: (fixed: boolean) => void;
};

export function useTracingDevices(
  camera: boolean,
  zoom: number,
  fixed: boolean,
  interrupt: () => void,
  canSwitchLens: () => boolean,
  restoreZoom: (value: number) => void,
) {
  const video = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState<CameraSession>();
  const [applied, setApplied] = useState({ optical: 1, digital: 1 });
  const visible = useVisible(interrupt);
  const restore = useEffectEvent(restoreZoom);
  useEffect(() => session?.select(zoom), [session, zoom]);
  useEffect(() => session?.focus(fixed), [session, fixed]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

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
    setNotice("");
    setSession(undefined);
    setApplied({ optical: 1, digital: 1 });
    const player = video.current;
    if (!visible || !camera || !player) return;
    let active = true;
    let stream: MediaStream | undefined;
    let track: MediaStreamTrack | undefined;
    let devices: MediaDeviceInfo[] = [];
    let deviceId: string | undefined;
    let unlock: Awaited<ReturnType<typeof lockFocus>>;
    const currentLens = () =>
      lensType(track?.label ?? "") ??
      lensType(devices.find((d) => d.deviceId === deviceId)?.label ?? "");
    let selected = 1;
    let generation = 0;
    let queue = Promise.resolve();
    const stop = () => {
      player.removeEventListener("error", failed);
      stream?.getTracks().forEach((t) => {
        t.removeEventListener("ended", failed);
        t.stop();
      });
      stream = undefined;
      track = undefined;
      deviceId = undefined;
      unlock = undefined;
      player.srcObject = null;
    };
    function failed(error: unknown) {
      if (!active) return;
      active = false;
      interrupt();
      stop();
      setUnavailable(cameraError(error));
    }

    async function open(id?: string) {
      // iOS puede exigir que soltemos la cámara anterior antes de abrir otra.
      stop();
      const feed = await navigator.mediaDevices.getUserMedia(
        id
          ? {
              video: { ...cameraConstraints.video, deviceId: { exact: id } },
            }
          : cameraConstraints,
      );
      if (!active) {
        feed.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = feed;
      const videos = feed.getVideoTracks?.();
      track = videos?.[0];
      if (videos && (!track || track.readyState === "ended")) throw Error();
      deviceId = id;
      try {
        deviceId = track?.getSettings?.()?.deviceId || id;
      } catch {
        // Si falta getSettings se conserva el identificador solicitado.
      }
      feed.getTracks().forEach((t) => t.addEventListener("ended", failed));
    }

    async function start() {
      await open();
      if (!active) return;
      // Tras el permiso aparecen las etiquetas y los identificadores locales.
      try {
        devices = await navigator.mediaDevices.enumerateDevices();
      } catch {
        // El zoom unificado puede funcionar sin lista de cámaras.
      }
      if (!active) return;
      const lenses = findLenses(devices);
      const initial = currentLens();
      const mainId =
        preferredLens(lenses, initial, 1) ??
        (initial === "wide" ? undefined : deviceId);
      if (initial === "wide") selected = 0.5;
      const rejected = new Set<string>();
      async function openMain() {
        if (mainId && !rejected.has(mainId)) {
          try {
            await open(mainId);
            if (deviceId !== mainId || currentLens() === "virtual")
              rejected.add(mainId);
            return;
          } catch {
            rejected.add(mainId);
            if (!active) return;
          }
        }
        await open();
      }
      async function select(target: number, version: number) {
        if (!active || version !== generation) return;
        let optical = 1;
        let message = "";
        const wide = target === 0.5;
        const current = currentLens();
        const candidate = preferredLens(lenses, current, target);
        const change =
          candidate && candidate !== deviceId && !rejected.has(candidate);
        // En 0,5x preferimos la ultra gran angular dedicada. Sin ella,
        // acepta el zoom unificado solo si la pista confirma el resultado.
        if (
          wide &&
          current !== "wide" &&
          track &&
          supportsWideZoom(track) &&
          (!lenses.wide || !canSwitchLens())
        ) {
          optical = await nativeZoom(track, 0.5);
        }
        if (!active) return;
        const switchWide = wide && change && optical > 0.6;
        const switchMain = !wide && (change || current === "wide");
        if ((switchWide || switchMain) && !canSwitchLens()) {
          setNotice(
            "Detén la grabación antes de cambiar de cámara en este navegador.",
          );
          restore(selected);
          return;
        }
        if (switchWide) {
          try {
            await open(candidate);
            if (!active) return;
            if (currentLens() !== "wide" && track && supportsWideZoom(track))
              optical = await nativeZoom(track, 0.5);
          } catch {
            if (!active) return;
          }
          if (!active) return;
          if (!stream || (currentLens() !== "wide" && optical > 0.6))
            await openMain();
        } else if (switchMain) {
          await openMain();
        }
        if (!active || !stream) return;
        // La primera pista concede el permiso. Muestra solo la elegida
        // para que ni el visor ni el grabador arranquen en la virtual.
        if (player!.srcObject !== stream) {
          player!.srcObject = stream;
          await player!.play();
          if (!active) return;
          player!.addEventListener("error", failed);
        }
        const dedicated = currentLens() === "wide";
        if (dedicated) {
          optical = 0.5;
          if (!wide) {
            target = 0.5;
            message = "Solo está disponible la cámara de 0,5x.";
          }
        } else if (!wide || optical > 0.6) {
          if (wide) {
            message = wideUnavailable;
            target = 1;
          }
          optical = track ? await nativeZoom(track, target) : 1;
        }
        if (!active || version !== generation) return;
        selected = target;
        setApplied({
          optical,
          digital: target < 1 ? 1 : Math.max(1, target / optical),
        });
        if (message) {
          setNotice(message);
          restore(target);
        }
      }
      setSession({
        focus(fixed) {
          queue = queue.then(async () => {
            if (!active || !track) return;
            if (fixed) unlock = await lockFocus(track);
            else {
              await unlock?.();
              unlock = undefined;
            }
          });
        },
        select(target) {
          const version = ++generation;
          queue = queue.then(() => select(target, version)).catch(failed);
        },
      });
    }
    void start().catch(failed);
    return () => {
      active = false;
      stop();
    };
  }, [camera, visible, attempt, interrupt, canSwitchLens]);
  return {
    video,
    unavailable: camera ? unavailable : "",
    retry: () => setAttempt((n) => n + 1),
    digitalZoom: applied.digital,
    opticalZoom: applied.optical,
    notice,
  };
}

export function useFullScreen() {
  const workspace = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);

  // Las barras de iOS pueden reducir la zona visible antes de actualizar dvh.
  // Solo compensamos la parte que aún queda fuera del área visible.
  useLayoutEffect(() => {
    const node = workspace.current;
    const viewport = window.visualViewport;
    if (!node || !viewport) return;
    const measure = () => {
      const covered =
        node.getBoundingClientRect().bottom -
        viewport.offsetTop -
        viewport.height;
      node.style.setProperty(
        "--bar-offset",
        Math.max(0, viewport.scale === 1 ? covered : 0) + "px",
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);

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
