import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Download, Share, X } from "lucide-react";
import {
  canShareVideo,
  elapsed,
  recordCamera,
  type Recording,
} from "./recording";

function Preview({ file, close }: { file: File; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const share = canShareVideo(file);
  useEffect(() => {
    const node = dialog.current!;
    const src = URL.createObjectURL(file);
    setUrl(src);
    node.showModal();
    return () => {
      node.close();
      URL.revokeObjectURL(src);
    };
  }, [file]);

  async function save() {
    try {
      await navigator.share({ files: [file], title: "Mis trazos" });
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError("No se pudo compartir el vídeo. Prueba a descargarlo.");
    }
  }

  return (
    <dialog
      className="record-preview"
      ref={dialog}
      aria-label="Tu grabación"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <div className="row">
        <h2>Tu grabación</h2>
        <button aria-label="Cerrar grabación" onClick={close}>
          <X />
        </button>
      </div>
      {url && <video src={url} controls playsInline />}
      <p>Solo se ha grabado la cámara, sin sonido ni plantilla.</p>
      {error && <p role="alert">{error}</p>}
      {share && (
        <button className="primary" onClick={save}>
          <Share /> Guardar o compartir
        </button>
      )}
      <a className={share ? "" : "primary"} href={url} download={file.name}>
        <Download /> Descargar vídeo
      </a>
      <button onClick={close}>Descartar</button>
    </dialog>
  );
}

export function CameraRecorder({
  video,
}: {
  video: RefObject<HTMLVideoElement | null>;
}) {
  const active = useRef<Recording | null>(null);
  const [phase, setPhase] = useState<"idle" | "recording" | "stopping">("idle");
  const [seconds, setSeconds] = useState(0);
  const [result, setResult] = useState<File | string | null>(null);

  useLayoutEffect(() => () => active.current?.dispose(), []);
  useEffect(() => {
    if (phase !== "recording") return;
    const start = performance.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((performance.now() - start) / 1000));
    }, 250);
    return () => clearInterval(timer);
  }, [phase]);

  function toggle() {
    if (active.current) {
      setPhase("stopping");
      active.current.stop();
      return;
    }
    setResult(null);
    const recording = recordCamera(
      video.current?.srcObject as MediaStream | null,
      (file) => {
        active.current = null;
        setPhase("idle");
        setResult(file);
      },
    );
    if (typeof recording === "string") return setResult(recording);
    active.current = recording;
    setSeconds(0);
    setPhase("recording");
  }

  const label =
    phase === "idle"
      ? "Grabar"
      : phase === "recording"
        ? "Detener"
        : "Preparando…";
  return (
    <div
      className="camera-recorder"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <button
        className="record-toggle"
        onClick={toggle}
        data-phase={phase}
        disabled={phase === "stopping"}
        aria-label={label}
      >
        {label}
        {phase === "recording" && <time>{elapsed(seconds)}</time>}
      </button>
      {typeof result === "string" ? (
        <div role="alert">
          {result}
          <button aria-label="Cerrar aviso" onClick={() => setResult(null)}>
            <X />
          </button>
        </div>
      ) : (
        result && <Preview file={result} close={() => setResult(null)} />
      )}
    </div>
  );
}
