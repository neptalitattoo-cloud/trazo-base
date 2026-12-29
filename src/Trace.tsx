import { CameraRecorder, useCameraRecorder } from "./CameraRecorder";
import {
  Calibration,
  CompactHelp,
  Corners,
  SurfaceControls,
  SurfaceStatus,
  TraceSteps,
  TraceArtwork,
  Peek,
  Unlock,
} from "./TraceControls";
import type { SurfaceMode } from "./ar/surfaceTracker";
import { useSurface } from "./ar/useSurface";
import {
  defaultFraming,
  loadProgress,
  saveProgress,
  selectTraceStep,
  type Framing,
  type TraceSource,
} from "./tracing";
import { useScreenPlane } from "./useScreenPlane";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
  type SetStateAction,
} from "react";
import {
  Camera,
  ChevronRight,
  Heart,
  Sparkles,
  Tablet,
  ChevronLeft,
  FlipHorizontal,
  Grid3X3,
  ImagePlus,
  Images,
  LockKeyhole,
  LockKeyholeOpen,
  Maximize,
  Move,
  Minimize,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  VideoOff,
} from "lucide-react";
import { categories, categoryFor, type Category } from "./catalog";
import { centered, transformReference, type Crop } from "./crop";
import { decode } from "./engine";
import { Templates, type Favorites } from "./Templates";
import { usePhotoGestures } from "./usePhotoGestures";
import { useFullScreen, useTracingDevices } from "./useTracingDevices";
import "./trace.css";

const filters = [
  ["all", "Todo"],
  ["favorites", "Favoritos"],
  ...[
    "portrait",
    "animal",
    "anime",
    "couple",
    "car",
    "fruit",
    "landscape",
    "botanical",
    "hand",
    "skull",
  ].map((id) => [
    id,
    id === "botanical"
      ? "Flores"
      : id === "hand"
        ? "Cuerpo"
        : categoryFor(id).name,
  ]),
];

type StudioProps = {
  favorites: Favorites;
  create: (cat: Category) => void;
  localHint?: string;
};

async function photoId(file: File) {
  try {
    const hash = await crypto.subtle.digest(
      "SHA-256",
      await file.arrayBuffer(),
    );
    return (
      "archivo-" +
      Array.from(new Uint8Array(hash), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("")
    );
  } catch {
    return undefined;
  }
}

function Picker({
  back,
  choose,
  favorites,
  create,
  localHint,
}: StudioProps & {
  back: () => void;
  choose: (source: TraceSource) => void;
}) {
  const [photos, showPhotos] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState("all");
  const items = categories.filter((c) =>
    filter === "favorites"
      ? favorites.ids.includes(c.id)
      : filter === "all" || filter === c.id,
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef("");
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      if (pending.current) URL.revokeObjectURL(pending.current);
      pending.current = "";
    },
    [],
  );
  async function upload(file: File) {
    setLoading(true);
    setError("");
    const url = URL.createObjectURL(file);
    pending.current = url;
    try {
      await decode(url);
      // Identificador local y estable sin guardar la foto ni su nombre.
      const id = await photoId(file);
      if (pending.current === url) {
        pending.current = "";
        choose({ frames: [url], step: 1, id });
      }
    } catch {
      URL.revokeObjectURL(url);
      setError("No se pudo abrir la foto. Prueba con otra.");
      setLoading(false);
    }
  }
  return (
    <div className="trace-picker">
      <div className="trace-heading">
        <button onClick={back}>
          <ChevronLeft />
          Volver
        </button>
        <h1>Estudio de calco</h1>
      </div>

      <fieldset disabled={loading}>
        {[gallery, camera].map((ref, i) => (
          <input
            key={i}
            hidden
            ref={ref}
            type="file"
            accept="image/*"
            capture={i ? "environment" : undefined}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
        ))}
        <div className="studio-actions">
          <button
            aria-label="Calca una foto"
            aria-expanded={uploading}
            onClick={() => setUploading(!uploading)}
          >
            <ImagePlus />
            <strong>Calca una foto</strong>
            <small>Usa tu galería o cámara</small>
          </button>
          <button
            aria-label="Generación con IA"
            onClick={() => create(categoryFor(filter))}
          >
            <Sparkles />
            <strong>Generación con IA</strong>
            <small>{localHint ?? "Crea un dibujo en 9 pasos"}</small>
          </button>
        </div>
        {uploading && (
          <div className="studio-upload">
            <p>Al calcar, tu foto se queda en este dispositivo.</p>
            <div className="actions trace-upload">
              <button onClick={() => gallery.current?.click()}>
                <ImagePlus /> Subir una foto
              </button>
              <button onClick={() => camera.current?.click()}>
                <Camera /> Cámara
              </button>
            </div>
            {loading && <p role="status">Abriendo la foto…</p>}
            {error && <p role="alert">{error}</p>}
          </div>
        )}
        <h2>Plantillas para calcar</h2>
        <div className="filters" role="group" aria-label="Filtrar plantillas">
          {filters.map(([id, name]) => (
            <button
              key={id}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {id === "favorites" && <Heart />}
              {name}
            </button>
          ))}
        </div>
        <div className="segments" role="group" aria-label="Tipo de plantilla">
          <button aria-pressed={!photos} onClick={() => showPhotos(false)}>
            Dibujos
          </button>
          <button aria-pressed={photos} onClick={() => showPhotos(true)}>
            Fotos
          </button>
        </div>
        {items.length ? (
          <div className="grid">
            <Templates
              items={items}
              photos={photos}
              favorites={favorites}
              choose={choose}
            />
          </div>
        ) : (
          <div className="empty">
            <Heart />
            <h2>Aún no tienes favoritos</h2>
            <p>Toca el corazón de una plantilla para guardarla aquí.</p>
            <button className="primary" onClick={() => setFilter("all")}>
              Ver plantillas
            </button>
          </div>
        )}
      </fieldset>
    </div>
  );
}

function Method({
  source,
  back,
  start,
}: {
  source: TraceSource;
  back: () => void;
  start: (camera: boolean, source: TraceSource) => void;
}) {
  const [last] = useState(() => loadProgress(source)?.step);
  const [step, setStep] = useState(
    source.template && last ? last : source.step,
  );
  const src = source.frames[step - 1];
  return (
    <div className="trace-method">
      <button onClick={back}>
        <ChevronLeft /> Volver
      </button>
      <h1>¿Cómo vas a calcar?</h1>
      <img src={src} alt="Imagen elegida para calcar" />
      {source.template && (
        <div
          className="segments start-step"
          role="group"
          aria-label="Paso inicial"
        >
          <button aria-pressed={step === 1} onClick={() => setStep(1)}>
            Desde el paso 1
          </button>
          <button aria-pressed={step === 9} onClick={() => setStep(9)}>
            Dibujo completo (paso 9)
          </button>
        </div>
      )}
      {last &&
        (source.template ? last !== 1 && last !== 9 : last !== source.step) && (
          <button
            className="resume"
            aria-pressed={step === last}
            onClick={() => setStep(step === last ? source.step : last)}
          >
            Continuar en el paso {last}
          </button>
        )}
      <button
        className="method-choice"
        aria-label="Dibujar con cámara"
        onClick={() => start(true, selectTraceStep(source, step))}
      >
        <Camera />
        <span>
          Dibujar con cámara
          <small>
            Apoya el móvil en libros o un trípode y mira la pantalla al calcar.
            Una pequeña marca junto a una esquina ayuda a reconocer los giros.
          </small>
        </span>
        <ChevronRight />
      </button>
      <button
        className="method-choice"
        aria-label="Dibujar en pantalla"
        onClick={() => start(false, selectTraceStep(source, step))}
      >
        <Tablet />
        <span>
          Dibujar en pantalla
          <small>
            Sube el brillo y coloca una hoja fina sobre la pantalla. En iPhone y
            iPad, Acceso guiado bloquea los gestos del sistema.
          </small>
        </span>
        <ChevronRight />
      </button>
    </div>
  );
}

function Range({
  label,
  min,
  max,
  value,
  set,
  disabled,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  disabled?: boolean;
  set: (value: number) => void;
}) {
  const display = value + (label === "Girar" ? "°" : "%");
  return (
    <label>
      {label}
      <input
        type="range"
        disabled={disabled}
        min={min}
        max={max}
        value={value}
        aria-label={label}
        aria-valuetext={display}
        onChange={(event) => set(+event.target.value)}
      />
      <strong>{display}</strong>
    </label>
  );
}

type BackGuard = { intercept: () => boolean };

function Workspace({
  initialCamera,
  source,
  setStep,
  back,
  change,
  guard,
  hidden,
}: {
  initialCamera: boolean;
  source: TraceSource;
  setStep: (step: number) => void;
  back: () => void;
  change: () => void;
  guard: Ref<BackGuard>;
  hidden: boolean;
}) {
  const [locked, setLocked] = useState(false);
  const [left, setLeft] = useState(true);
  const [camera, setCamera] = useState(initialCamera);
  const [framing, setFraming] = useState<Framing>(
    () => loadProgress(source) ?? defaultFraming(initialCamera),
  );
  const { grid, position, angle, flipped, opacity, zoom } = framing;
  const [undo, setUndo] = useState<Framing>();
  const [peek, setPeek] = useState(false);
  function adjust(changes: Partial<Framing>) {
    setFraming((prev) => ({ ...prev, ...changes }));
  }
  function setPosition(value: SetStateAction<Crop>) {
    setFraming((prev) => ({
      ...prev,
      position: typeof value === "function" ? value(prev.position) : value,
    }));
  }

  const persist = useEffectEvent(() =>
    saveProgress(source.id, { ...framing, step: source.step }),
  );
  useEffect(() => {
    const timer = window.setTimeout(persist, 200);
    return () => clearTimeout(timer);
  }, [framing, source.step]);
  useLayoutEffect(() => {
    window.addEventListener("pagehide", persist);
    return () => {
      window.removeEventListener("pagehide", persist);
      persist();
    };
  }, []);
  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(undefined), 5000);
    return () => clearTimeout(timer);
  }, [undo]);

  const [mode, setMode] = useState<SurfaceMode | null>(null);
  const [fixed, setFixed] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const recorder = useCameraRecorder();
  const { video, unavailable, retry, digitalZoom } = useTracingDevices(
    camera,
    zoom,
    recorder.stop,
  );
  const { workspace, expanded, toggle } = useFullScreen();
  const surface = useSurface(video, unavailable ? null : mode, digitalZoom);
  const { plane, marking } = surface;
  const screen = useScreenPlane(surface.stage, !camera);
  const gestures = usePhotoGestures(
    setPosition,
    transformReference,
    plane ?? screen.plane,
  );
  useImperativeHandle(guard, () => ({
    intercept() {
      if (recorder.guard(back) || locked) return true;
      if (!expanded) return false;
      void toggle();
      return true;
    },
  }));
  const movable =
    !unavailable && !locked && !fixed && !marking && (!mode || !!plane);
  const calibrating = !!mode && !plane;
  const { frames } = source;

  // Prepara los pasos sin sustituir el plano ni reiniciar la cámara al navegar.
  useEffect(() => {
    if (frames.length === 9)
      frames.forEach((src) => {
        const img = new Image();
        img.src = src;
        void img.decode().catch(() => {});
      });
  }, [frames]);

  function changeSurface(next: SurfaceMode | null) {
    if (mode === next) return;
    setMode(next);
    setAdjusting(false);
    setFixed(false);
  }
  function switchMode(project: boolean) {
    if (camera === project) return;
    function switchTo() {
      setLocked(false);
      setCamera(project);
      changeSurface(null);
      setUndo(undefined);
      adjust({ opacity: project ? 55 : 100 });
    }
    if (!recorder.guard(switchTo)) switchTo();
  }
  function reset() {
    setUndo(framing);
    setFraming(defaultFraming(camera));
  }
  const lock = (
    <button className="lock" onClick={() => setLocked(true)}>
      <LockKeyhole />
      Bloquear pantalla
    </button>
  );
  const scale = position.zoom;
  const steps = (
    <TraceSteps
      source={source}
      setStep={setStep}
      compact={expanded || locked}
    />
  );
  return (
    <div
      className={
        "trace-room" +
        (camera ? " camera-room" : "") +
        (locked ? " locked" : "") +
        (expanded ? " expanded" : "")
      }
      ref={workspace}
      hidden={hidden}
      inert={hidden}
    >
      {!expanded && (
        <div className="trace-top" inert={locked} aria-hidden={locked}>
          <div className="trace-heading">
            <button
              onClick={() => {
                if (!recorder.guard(back)) back();
              }}
            >
              <ChevronLeft />
              Volver
            </button>
            <h1>Modo calco</h1>
            <button
              onClick={() => {
                if (!recorder.guard(change)) change();
              }}
            >
              <Images />
              Cambiar
            </button>
          </div>
          <div className="segments" role="group" aria-label="Modo de dibujo">
            <button aria-pressed={!camera} onClick={() => switchMode(false)}>
              Calco en pantalla
            </button>
            <button aria-pressed={camera} onClick={() => switchMode(true)}>
              Proyector con cámara
            </button>
          </div>
          {camera ? (
            !unavailable && (
              <SurfaceControls
                mode={mode}
                change={changeSurface}
                surface={surface}
              />
            )
          ) : (
            <p className="trace-tip">
              <Sun />
              Sube el brillo de tu pantalla y coloca el papel encima
            </p>
          )}
        </div>
      )}
      <div
        ref={surface.stage}
        className={
          "trace-stage" +
          (camera ? " with-camera" : "") +
          (marking ? " marking" : "")
        }
        {...gestures}
        onPointerDown={
          marking && !locked
            ? (e) => {
                if (e.button === 0 && e.isPrimary)
                  surface.putPoint(e.clientX, e.clientY);
              }
            : movable
              ? gestures.onPointerDown
              : undefined
        }
        onPointerMove={movable ? gestures.onPointerMove : undefined}
        role="group"
        aria-label="Imagen para calcar"
        tabIndex={movable ? 0 : -1}
        onKeyDown={(e) => {
          if (!movable) return;
          const dx =
            e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          const dy = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
          if (!dx && !dy) return;
          e.preventDefault();
          setPosition(
            transformReference(position, scale, centered, {
              x: dx / 100,
              y: dy / 100,
            }),
          );
        }}
      >
        {camera && (
          <video
            ref={video}
            className="live"
            muted
            playsInline
            autoPlay
            style={{ transform: `scale(${digitalZoom})` }}
          />
        )}
        {unavailable ? (
          <div className="camera-error" role="alert">
            <VideoOff />
            <h2>No se pudo abrir la cámara</h2>
            <p>{unavailable}</p>
            <button
              className="primary"
              onClick={() => {
                setLocked(false);
                retry();
              }}
            >
              Reintentar
            </button>
            <button onClick={() => switchMode(false)}>
              Usar Calco en pantalla
            </button>
          </div>
        ) : (
          <>
            {!calibrating && (
              <TraceArtwork
                source={source}
                angle={angle}
                position={position}
                flipped={flipped}
                opacity={
                  peek
                    ? 0
                    : surface.status === "holding"
                      ? opacity * 0.72
                      : opacity
                }
                projection={plane?.style}
                screen={screen.plane?.style}
                camera={camera}
              />
            )}
            {marking && !locked && <Corners surface={surface} />}
            {camera && !locked && !calibrating && <Peek set={setPeek} />}
            {grid && !camera && (
              <div className="trace-grid" aria-hidden="true" />
            )}
          </>
        )}
        {camera && (
          <CameraRecorder
            recorder={recorder}
            digital={digitalZoom > 1}
            hidden={locked || !!unavailable}
            start={() =>
              recorder.start(video.current?.srcObject as MediaStream | null)
            }
          />
        )}
        {!locked &&
          !fixed &&
          !unavailable &&
          !calibrating &&
          (undo || screen.notice) && (
            <div
              className="trace-notice"
              role="status"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {undo ? (
                <>
                  Encuadre restablecido
                  <button
                    onClick={() => {
                      setFraming(undo);
                      setUndo(undefined);
                    }}
                  >
                    Deshacer
                  </button>
                </>
              ) : (
                <>
                  Se ha mantenido el tamaño
                  <button onClick={screen.refit}>Ajustar a la pantalla</button>
                </>
              )}
            </div>
          )}
      </div>
      {recorder.dialogs}
      {(expanded || locked) && !unavailable && (
        <div className="trace-compact">
          {steps}
          {mode && <SurfaceStatus surface={surface} />}
          {expanded && mode && (
            <CompactHelp surface={surface} locked={locked} />
          )}
        </div>
      )}
      {!unavailable && (
        <>
          {expanded ? (
            <>
              <div
                className="trace-floating"
                inert={locked}
                aria-hidden={locked}
              >
                <button
                  aria-label="Salir de pantalla completa"
                  onClick={toggle}
                >
                  <Minimize />
                </button>
                {lock}
              </div>
            </>
          ) : (
            <div className="trace-tools" inert={locked} aria-hidden={locked}>
              <TraceSteps source={source} setStep={setStep} compact={false} />
              {calibrating ? (
                <Calibration surface={surface} />
              ) : (
                <>
                  <div className="trace-sliders">
                    <Range
                      label="Opacidad"
                      min={10}
                      max={100}
                      value={opacity}
                      set={(opacity) => adjust({ opacity })}
                    />
                    {(!mode || adjusting) && (
                      <>
                        <Range
                          label="Escala"
                          min={50}
                          max={200}
                          value={Math.round(scale * 100)}
                          disabled={fixed}
                          set={(v) =>
                            setPosition(transformReference(position, v / 100))
                          }
                        />
                        <Range
                          label="Girar"
                          min={-180}
                          max={180}
                          value={angle}
                          disabled={fixed}
                          set={(angle) => adjust({ angle })}
                        />
                      </>
                    )}
                  </div>
                  <div
                    className={
                      "trace-actions" + (mode ? " anchored-tools" : "")
                    }
                  >
                    {mode && (
                      <button
                        aria-label="Ajustar encuadre"
                        aria-expanded={adjusting}
                        disabled={fixed}
                        onClick={() => setAdjusting(!adjusting)}
                      >
                        <SlidersHorizontal />
                        Ajustar
                      </button>
                    )}
                    <button
                      disabled={fixed}
                      aria-pressed={flipped}
                      onClick={() => adjust({ flipped: !flipped })}
                    >
                      <FlipHorizontal />
                      Voltear
                    </button>
                    {camera ? (
                      <button
                        disabled={fixed}
                        aria-label="Zoom de cámara"
                        aria-pressed={zoom === 2}
                        onClick={() => adjust({ zoom: zoom === 1 ? 2 : 1 })}
                      >
                        <b>{zoom}x</b>Zoom
                      </button>
                    ) : (
                      <button
                        aria-pressed={grid}
                        onClick={() => adjust({ grid: !grid })}
                      >
                        <Grid3X3 />
                        Cuadrícula
                      </button>
                    )}
                    <button onClick={toggle}>
                      <Maximize />
                      Pantalla completa
                    </button>
                    <button disabled={fixed} onClick={reset}>
                      <RotateCcw />
                      Restablecer
                    </button>
                  </div>
                  <div className="trace-locks">
                    <button
                      className="position-lock"
                      aria-pressed={fixed}
                      onClick={() => setFixed(!fixed)}
                    >
                      {fixed ? <LockKeyholeOpen /> : <Move />}
                      {fixed ? "Ajustar posición" : "Bloquear posición"}
                    </button>
                    {lock}
                  </div>
                </>
              )}
            </div>
          )}
          {locked && (
            <Unlock
              left={left}
              move={() => setLeft(!left)}
              unlock={() => setLocked(false)}
            />
          )}
        </>
      )}
    </div>
  );
}

export function Trace({
  initial,
  close,
  favorites,
  create,
  localHint,
}: StudioProps & {
  initial: TraceSource | null;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState(initial);
  const [picking, setPicking] = useState(!initial);
  const [session, setSession] = useState<{
    source: TraceSource;
    camera: boolean;
    fromPicker: boolean;
    key: number;
  }>();
  const guard = useRef<BackGuard>(null);
  const stage = choice ? "method" : picking ? "picker" : "workspace";
  useLayoutEffect(() => {
    dialog.current!.scrollTop = 0;
  }, [stage]);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  const upload = session?.source.frames[0];
  useEffect(
    () => () => {
      if (upload?.startsWith("blob:")) URL.revokeObjectURL(upload);
    },
    [upload],
  );

  function exitWorkspace() {
    if (!session?.fromPicker) {
      close();
      return false;
    }
    setSession(undefined);
    setPicking(true);
    return true;
  }
  function back() {
    if (stage === "workspace") {
      if (guard.current?.intercept()) return true;
      return exitWorkspace();
    }
    if (choice && picking) {
      const url = choice.frames[0];
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      setChoice(null);
      return true;
    }
    if (picking && session) {
      setPicking(false);
      return true;
    }
    close();
    return false;
  }

  // Una sola entrada mientras el estudio está abierto. Al deslizar hacia
  // atrás, sólo se repone si seguimos dentro (incluida la vista previa).
  const onBack = useEffectEvent(back);
  useEffect(() => {
    const keep = () => history.pushState({ ...history.state, trazo: true }, "");
    const pop = () => {
      if (onBack()) keep();
    };
    if (!history.state?.trazo) keep();
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      if (history.state?.trazo) history.back();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="trace-dialog"
      aria-label="Modo calco"
      onCancel={(event) => {
        event.preventDefault();
        back();
      }}
    >
      {session && (
        <Workspace
          key={session.key}
          initialCamera={session.camera}
          hidden={stage !== "workspace"}
          guard={guard}
          source={session.source}
          setStep={(step) =>
            setSession({
              ...session,
              source: selectTraceStep(session.source, step),
            })
          }
          back={exitWorkspace}
          change={() => setPicking(true)}
        />
      )}
      {choice ? (
        <Method
          source={choice}
          back={back}
          start={(camera, source) => {
            setSession({
              source,
              camera,
              fromPicker: picking,
              key: (session?.key ?? 0) + 1,
            });
            setChoice(null);
            setPicking(false);
          }}
        />
      ) : (
        picking && (
          <Picker
            create={create}
            localHint={localHint}
            favorites={favorites}
            back={back}
            choose={setChoice}
          />
        )
      )}
    </dialog>
  );
}
