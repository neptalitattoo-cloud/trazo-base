import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Download, Pause, Play, Share, X } from "lucide-react";
import {
  canShareVideo,
  elapsed,
  recordCamera,
  type Recording,
} from "./recording";

function RecordingDialog({
  title,
  cancel,
  children,
}: {
  title: string;
  cancel: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="record-preview"
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }}
    >
      <div className="row">
        <h2>{title}</h2>
        <button
          aria-label={
            title === "Tu grabación" ? "Cerrar grabación" : "Cancelar"
          }
          onClick={cancel}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Preview({
  file,
  close,
  discard,
  confirm,
  cancel,
  saved,
}: {
  file: File;
  close: () => void;
  discard: () => void;
  confirm: boolean;
  cancel: () => void;
  saved: () => void;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const share = canShareVideo(file);
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);

  async function save() {
    try {
      await navigator.share({ files: [file], title: "Mis trazos" });
      saved();
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError("No se pudo compartir el vídeo. Prueba a descargarlo.");
    }
  }

  return (
    <RecordingDialog title="Tu grabación" cancel={confirm ? cancel : close}>
      {url && <video src={url} controls playsInline />}
      <p>Solo se ha grabado la cámara, sin sonido ni plantilla.</p>
      {error && <p role="alert">{error}</p>}
      {share && (
        <button className="primary" onClick={save}>
          <Share /> Guardar o compartir
        </button>
      )}
      {url && (
        <a
          className={share ? "" : "primary"}
          href={url}
          download={file.name}
          onClick={saved}
        >
          <Download /> Descargar vídeo
        </a>
      )}
      {confirm ? (
        <div className="discard-check">
          <p role="status">¿Descartar el vídeo sin guardarlo?</p>
          <div className="row">
            <button onClick={cancel}>Cancelar</button>
            <button onClick={discard}>Sí, descartar</button>
          </div>
        </div>
      ) : (
        <button onClick={close}>Descartar</button>
      )}
    </RecordingDialog>
  );
}

// Vive en el espacio de trabajo, incluso sin vídeo, mientras se completa la
// última entrega asíncrona de MediaRecorder y durante la vista previa.
export function useCameraRecorder() {
  const active = useRef<Recording | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "recording" | "paused" | "stopping"
  >("idle");
  const [warning, setWarning] = useState("");
  const [result, setResult] = useState<File | string | null>(null);
  const [asking, setAsking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [saved, setSaved] = useState(false);
  const pending = useRef<(() => void) | null>(null);

  useLayoutEffect(() => () => active.current?.dispose(), []);
  useEffect(() => {
    if (phase === "idle" && (!(result instanceof File) || saved)) return;
    // Cerrar o recargar la pestaña no produce popstate.
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase, result, saved]);
  const stop = useCallback(() => {
    if (!active.current) return;
    setAsking(false);
    setPhase("stopping");
    active.current.stop();
  }, []);

  function start(video: HTMLVideoElement | null) {
    if (active.current) return;
    setResult(null);
    setSaved(false);
    setConfirm(false);
    setWarning("");
    const recording = recordCamera(
      video?.srcObject as MediaStream | null,
      (file) => {
        active.current = null;
        setPhase("idle");
        setAsking(false);
        if (typeof file === "string") pending.current = null;
        setResult(file);
        setWarning("");
      },
      video ?? undefined,
    );
    if (typeof recording === "string") return setResult(recording);
    active.current = recording;
    setPhase("recording");
  }

  function togglePause() {
    const current = active.current;
    if (!current) return;
    if (phase === "paused") {
      if (current.resume()) setPhase("recording");
    } else if (current.pause()) setPhase("paused");
    setWarning(current.warning);
  }

  const seconds = useCallback(() => active.current?.seconds() ?? 0, []);
  const canSwitchLens = useCallback(
    () => !active.current || active.current.canvas,
    [],
  );

  function cancel() {
    pending.current = null;
    setAsking(false);
  }
  function finish() {
    setResult(null);
    setConfirm(false);
    pending.current?.();
    pending.current = null;
  }
  function close() {
    if (saved) finish();
    else setConfirm(true);
  }

  // También se llama desde popstate, que no pasa por el evento cancel de dialog.
  function guard(leave: () => void) {
    if (result instanceof File) {
      if (confirm) setConfirm(false);
      else close();
    } else if (asking) cancel();
    else if (phase === "recording" || phase === "paused") {
      pending.current = leave;
      setAsking(true);
    } else if (phase === "idle") {
      return false;
    }
    return true;
  }
  const dialogs = asking ? (
    <RecordingDialog title="¿Detener y guardar?" cancel={cancel}>
      <p>Podrás ver y guardar el vídeo antes de salir.</p>
      <button className="primary" onClick={stop}>
        Detener y ver vídeo
      </button>
      <button onClick={cancel}>
        {phase === "paused" ? "Mantener en pausa" : "Seguir grabando"}
      </button>
    </RecordingDialog>
  ) : (
    result instanceof File && (
      <Preview
        file={result}
        confirm={confirm}
        close={close}
        cancel={() => setConfirm(false)}
        discard={finish}
        saved={() => {
          setSaved(true);
          setConfirm(false);
        }}
      />
    )
  );
  return {
    phase,
    togglePause,
    seconds,
    warning,
    canSwitchLens,
    stop,
    start,
    guard,
    dialogs,
    error: typeof result === "string" ? result : "",
    clear: () => setResult(null),
  };
}

export function CameraRecorder({
  recorder,
  start,
  digital,
  hidden,
}: {
  recorder: ReturnType<typeof useCameraRecorder>;
  start: () => void;
  digital: boolean;
  hidden: boolean;
}) {
  const { phase, error, clear, stop, seconds, warning, togglePause } = recorder;
  const [time, setTime] = useState(0);
  useEffect(() => {
    const sync = () => setTime(seconds());
    sync();
    if (phase !== "recording") return;
    const timer = window.setInterval(sync, 200);
    return () => clearInterval(timer);
  }, [phase, seconds]);

  const paused = phase === "paused";
  const running = paused || phase === "recording";
  const label =
    phase === "idle" ? "Grabar" : running ? "Detener" : "Preparando…";
  return (
    <div
      className="camera-recorder"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {(!hidden || phase !== "idle") && (
        <>
          <div className="record-pill" data-phase={phase}>
            <button
              className="record-toggle"
              onClick={phase === "idle" ? start : stop}
              data-phase={phase}
              disabled={phase === "stopping"}
              aria-label={label}
              title={label}
            >
              {running ? <time>{elapsed(time)}</time> : label}
            </button>
            {running && (
              <button
                onClick={togglePause}
                aria-label={paused ? "Reanudar" : "Pausar"}
              >
                {paused ? <Play /> : <Pause />}
                {paused ? "Reanudar" : "Pausar"}
              </button>
            )}
          </div>
          {warning ? (
            <small role="status">{warning}</small>
          ) : (
            digital && <small>El vídeo se graba sin el zoom de pantalla.</small>
          )}
        </>
      )}
      {error && (
        <div role="alert">
          {error}
          <button aria-label="Cerrar aviso" onClick={clear}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
