import { CameraRecorder } from "./CameraRecorder";
import {
  Calibration,
  Corners,
  SurfaceControls,
  SurfaceStatus,
  TraceSteps,
  TraceArtwork,
} from "./TraceControls";
import type { SurfaceMode } from "./ar/surfaceTracker";
import { useSurface } from "./ar/useSurface";
import { selectTraceStep, type TraceSource } from "./tracing";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { centered, transformReference } from "./crop";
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
      if (pending.current === url) {
        pending.current = "";
        choose({ frames: [url], step: 1 });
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
  src,
  back,
  start,
}: {
  src: string;
  back: () => void;
  start: (camera: boolean) => void;
}) {
  return (
    <div className="trace-method">
      <button onClick={back}>
        <ChevronLeft /> Volver
      </button>
      <h1>¿Cómo vas a calcar?</h1>
      <img src={src} alt="Imagen elegida para calcar" />
      <button aria-label="Dibujar con cámara" onClick={() => start(true)}>
        <Camera />
        <span>
          Dibujar con cámara
          <small>
            Apoya el teléfono sobre unos libros o un trípode. Mira la pantalla
            mientras trazas sobre el papel.
          </small>
        </span>
        <ChevronRight />
      </button>
      <button aria-label="Dibujar en pantalla" onClick={() => start(false)}>
        <Tablet />
        <span>
          Dibujar en pantalla
          <small>
            Sube el brillo y coloca una hoja fina sobre la pantalla para seguir
            las líneas.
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

function Workspace({
  initialCamera,
  source,
  setStep,
  back,
  change,
  locked,
  setLocked,
}: {
  initialCamera: boolean;
  source: TraceSource;
  setStep: (step: number) => void;
  back: () => void;
  change: () => void;
  locked: boolean;
  setLocked: (v: boolean) => void;
}) {
  const [camera, setCamera] = useState(initialCamera);
  const [grid, setGrid] = useState(false);
  const [position, setPosition] = useState(centered);
  const [angle, setAngle] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [opacity, setOpacity] = useState(initialCamera ? 55 : 100);
  const [zoom, setZoom] = useState(1);
  const [mode, setMode] = useState<SurfaceMode | null>(null);
  const [fixed, setFixed] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const { video, unavailable } = useTracingDevices(camera);
  const { workspace, expanded, toggle } = useFullScreen();
  const surface = useSurface(video, unavailable ? null : mode, zoom);
  const { plane, marking } = surface;
  const gestures = usePhotoGestures(setPosition, transformReference, plane);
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
    setCamera(project);
    changeSurface(null);
    setZoom(1);
    setOpacity(project ? 55 : 100);
  }
  function reset() {
    setPosition(centered);
    setFlipped(false);
    setAngle(0);
    setOpacity(camera ? 55 : 100);
    setZoom(1);
    setGrid(false);
  }
  const lock = (
    <button className="lock" onClick={() => setLocked(true)}>
      <LockKeyhole />
      Bloquear pantalla
    </button>
  );
  const scale = position.zoom;
  const steps = (
    <TraceSteps source={source} setStep={setStep} compact={expanded} />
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
    >
      {!expanded && (
        <div className="trace-top">
          <div className="trace-heading">
            <button onClick={back}>
              <ChevronLeft />
              Volver
            </button>
            <h1>Modo calco</h1>
            <button onClick={change}>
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
          (marking ? " marking" : mode === "paper" ? " paper" : "")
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
            style={{ transform: `scale(${zoom})` }}
          />
        )}
        {unavailable ? (
          <div className="camera-error" role="alert">
            <VideoOff />
            <h2>No se pudo abrir la cámara</h2>
            <p>
              Comprueba que tienes una cámara disponible y que el navegador
              tiene permiso para usarla.
            </p>
            <button
              className="primary"
              onClick={() => {
                setLocked(false);
                switchMode(false);
              }}
            >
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
                opacity={opacity}
                projection={plane?.style}
              />
            )}
            {marking && <Corners surface={surface} />}
            {camera && <CameraRecorder video={video} />}
            {grid && !camera && (
              <div className="trace-grid" aria-hidden="true" />
            )}
          </>
        )}
      </div>
      {locked && mode && !expanded && !unavailable && (
        <div className="trace-compact">
          <SurfaceStatus surface={surface} />
        </div>
      )}
      {!unavailable && (
        <>
          {expanded ? (
            <>
              <div className="trace-compact">
                {steps}
                {mode && <SurfaceStatus surface={surface} />}
              </div>
              <div className="trace-floating">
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
            <div className="trace-tools">
              {steps}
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
                      set={setOpacity}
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
                          set={setAngle}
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
                      onClick={() => setFlipped(!flipped)}
                    >
                      <FlipHorizontal />
                      Voltear
                    </button>
                    {camera ? (
                      <button
                        aria-label="Zoom de cámara"
                        aria-pressed={zoom === 2}
                        onClick={() => setZoom(zoom === 1 ? 2 : 1)}
                      >
                        <b>{zoom}x</b>Zoom
                      </button>
                    ) : (
                      <button
                        aria-pressed={grid}
                        onClick={() => setGrid(!grid)}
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
                    {mode && (
                      <button
                        className="position-lock"
                        aria-pressed={fixed}
                        onClick={() => setFixed(!fixed)}
                      >
                        {fixed ? <LockKeyholeOpen /> : <Move />}
                        {fixed ? "Ajustar posición" : "Bloquear posición"}
                      </button>
                    )}
                    {lock}
                  </div>
                </>
              )}
            </div>
          )}
          {locked && (
            <button
              className="unlock"
              autoFocus
              onClick={() => setLocked(false)}
            >
              <LockKeyholeOpen />
              Desbloquear
            </button>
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
  const [source, setSource] = useState(initial);
  const src = source?.frames[source.step - 1] ?? "";
  const [locked, setLocked] = useState(false);
  const [stage, setStage] = useState<"picker" | "method" | "workspace">(
    initial ? "method" : "picker",
  );
  const [camera, setCamera] = useState(false);
  const [fromPicker, setFromPicker] = useState(false);
  useLayoutEffect(() => {
    dialog.current!.scrollTop = 0;
  }, [stage]);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(
    () => () => {
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    },
    [src],
  );
  function back() {
    if (stage === "picker" && src) setStage("workspace");
    else if (stage === "method" && fromPicker) {
      setSource(null);
      setStage("picker");
    } else close();
  }
  return (
    <dialog
      ref={dialog}
      className="trace-dialog"
      aria-label="Modo calco"
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) back();
      }}
    >
      {stage === "picker" ? (
        <Picker
          create={create}
          localHint={localHint}
          favorites={favorites}
          back={back}
          choose={(next) => {
            setSource(next);
            setFromPicker(true);
            setStage("method");
          }}
        />
      ) : stage === "method" ? (
        <Method
          src={src}
          back={back}
          start={(project) => {
            setCamera(project);
            setStage("workspace");
          }}
        />
      ) : (
        <Workspace
          initialCamera={camera}
          locked={locked}
          setLocked={setLocked}
          source={source!}
          setStep={(step) => setSource(selectTraceStep(source!, step))}
          back={back}
          change={() => setStage("picker")}
        />
      )}
    </dialog>
  );
}
