import { useEffect, useRef, useState } from "react";

// Al cambiar de aplicación se libera la cámara y el bloqueo de suspensión.
// Volver a primer plano crea una sesión nueva, incluso al volver desde la caché.
function useVisible() {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const sync = () => setVisible(!document.hidden);
    const hide = () => setVisible(false);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", sync);
    };
  }, []);
  return visible;
}

export function useTracingDevices(camera: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const visible = useVisible();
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
    setUnavailable(false);
    const player = video.current;
    if (!visible || !camera || !player) return;
    let active = true;
    let stream: MediaStream | undefined;
    const stop = () => {
      stream?.getTracks().forEach((track) => {
        track.removeEventListener("ended", failed);
        track.stop();
      });
      stream = undefined;
      player.srcObject = null;
    };
    function failed() {
      if (active) {
        stop();
        setUnavailable(true);
      }
    }
    const start = async () => {
      try {
        const feed = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
        });
        // El permiso puede llegar cuando el usuario ya ha cambiado de modo.
        if (!active) {
          feed.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = feed;
        stream
          .getTracks()
          .forEach((track) => track.addEventListener("ended", failed));
        player.srcObject = stream;
        await player.play();
      } catch {
        failed();
      }
    };
    void start();
    return () => {
      active = false;
      stop();
    };
  }, [camera, visible]);
  return { video, unavailable: camera && unavailable };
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
