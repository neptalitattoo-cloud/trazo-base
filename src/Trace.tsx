import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ChevronLeft,
  FlipHorizontal,
  Grid3X3,
  ImagePlus,
  Images,
  LockKeyhole,
  LockKeyholeOpen,
  Maximize,
  Minimize,
  RotateCcw,
  Sun,
  VideoOff,
} from "lucide-react";
import { art, categories } from "./catalog";
import { centered, transformReference } from "./crop";
import { decode } from "./engine";
import { usePracticeSheets } from "./practice";
import { usePhotoGestures } from "./usePhotoGestures";
import { useFullScreen, useTracingDevices } from "./useTracingDevices";
import "./trace.css";

function Picker({
  back,
  choose,
}: {
  back: () => void;
  choose: (src: string) => void;
}) {
  const [photos, showPhotos] = useState(false);
  const { frames, retry } = usePracticeSheets();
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
        choose(url);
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
        <h1>Modo calco</h1>
      </div>
      <p>Elige lo que quieres calcar. Tu foto se queda en este dispositivo.</p>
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
        <div className="actions trace-upload">
          <button onClick={() => gallery.current?.click()}>
            <ImagePlus />
            Subir una foto
          </button>
          <button onClick={() => camera.current?.click()}>
            <Camera />
            Cámara
          </button>
        </div>
        {loading && <p role="status">Abriendo la foto…</p>}
        {error && <p role="alert">{error}</p>}
        <h2>Plantillas de práctica</h2>
        <div className="segments" role="group" aria-label="Tipo de plantilla">
          <button aria-pressed={!photos} onClick={() => showPhotos(false)}>
            Dibujos
          </button>
          <button aria-pressed={photos} onClick={() => showPhotos(true)}>
            Fotos
          </button>
        </div>
        <div className="grid">
          {categories.map((c) => {
            const steps = frames[c.id];
            const src = photos ? art(c) : steps?.[8];
            const failed = !photos && steps === null;
            return (
              <button
                className={"card " + c.id}
                key={c.id}
                disabled={!src && !failed}
                onClick={() => (src ? choose(src) : retry())}
              >
                <div className="art">
                  {src && (
                    <img
                      className={photos ? "template-photo" : "sketch"}
                      src={src}
                      alt=""
                    />
                  )}
                </div>
                <span>
                  {failed ? "Reintentar carga de " : ""}
                  {c.name}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

function Range({
  label,
  min,
  max,
  value,
  set,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  set: (value: number) => void;
}) {
  const display = value + (label === "Girar" ? "°" : "%");
  return (
    <label>
      {label}
      <input
        type="range"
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
  src,
  back,
  change,
  locked,
  setLocked,
}: {
  src: string;
  back: () => void;
  change: () => void;
  locked: boolean;
  setLocked: (v: boolean) => void;
}) {
  const [camera, setCamera] = useState(false);
  const [grid, setGrid] = useState(false);
  const [position, setPosition] = useState(centered);
  const [angle, setAngle] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [opacity, setOpacity] = useState(100);
  const [zoom, setZoom] = useState(1);
  const { video, unavailable } = useTracingDevices(camera);
  const { workspace, expanded, toggle } = useFullScreen();
  const gestures = usePhotoGestures(setPosition, transformReference);

  function switchMode(project: boolean) {
    if (camera === project) return;
    setCamera(project);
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
  const { x, y, zoom: scale } = position;
  return (
    <div
      className={
        "trace-room" + (locked ? " locked" : "") + (expanded ? " expanded" : "")
      }
      ref={workspace}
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
          <p className="trace-tip">
            {camera ? (
              "Apoya el teléfono sobre un vaso, libros o trípode para calcar sobre el papel"
            ) : (
              <>
                <Sun />
                Sube el brillo de tu pantalla y coloca el papel encima
              </>
            )}
          </p>
        </div>
      )}
      {unavailable ? (
        <div className="camera-error" role="alert">
          <VideoOff />
          <h2>No se pudo abrir la cámara</h2>
          <p>
            Comprueba que tienes una cámara disponible y que el navegador tiene
            permiso para usarla.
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
          <div
            className="trace-stage"
            {...gestures}
            onPointerDown={locked ? undefined : gestures.onPointerDown}
            onPointerMove={locked ? undefined : gestures.onPointerMove}
            role="group"
            aria-label="Imagen para calcar"
            tabIndex={locked ? -1 : 0}
            onKeyDown={(e) => {
              if (locked) return;
              const dx =
                e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              const dy =
                e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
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
            <img
              src={src}
              draggable={false}
              alt="Plantilla para calcar"
              style={{
                opacity: opacity / 100,
                transform: `translate(${x * 100}%, ${y * 100}%) scale(${scale}) scaleX(${flipped ? -1 : 1}) rotate(${angle}deg)`,
              }}
            />
          </div>
          {grid && <div className="trace-grid" aria-hidden="true" />}
          {expanded ? (
            <div className="trace-floating">
              <button aria-label="Salir de pantalla completa" onClick={toggle}>
                <Minimize />
              </button>
              {lock}
            </div>
          ) : (
            <div className="trace-tools">
              <div className="trace-sliders">
                <Range
                  label="Opacidad"
                  min={10}
                  max={100}
                  value={opacity}
                  set={setOpacity}
                />
                <Range
                  label="Escala"
                  min={50}
                  max={200}
                  value={Math.round(scale * 100)}
                  set={(v) =>
                    setPosition(transformReference(position, v / 100))
                  }
                />
                <Range
                  label="Girar"
                  min={-180}
                  max={180}
                  value={angle}
                  set={setAngle}
                />
              </div>
              <div className="trace-actions">
                <button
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
                  <button aria-pressed={grid} onClick={() => setGrid(!grid)}>
                    <Grid3X3 />
                    Cuadrícula
                  </button>
                )}
                <button onClick={toggle}>
                  <Maximize />
                  Pantalla completa
                </button>
                <button onClick={reset}>
                  <RotateCcw />
                  Restablecer
                </button>
              </div>
              {lock}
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
}: {
  initial: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState(initial);
  const [locked, setLocked] = useState(false);
  const [picking, setPicking] = useState(!initial);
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
    if (picking && src) setPicking(false);
    else close();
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
      {picking ? (
        <Picker
          back={back}
          choose={(url) => {
            setSrc(url);
            setPicking(false);
          }}
        />
      ) : (
        <Workspace
          locked={locked}
          setLocked={setLocked}
          src={src}
          back={back}
          change={() => setPicking(true)}
        />
      )}
    </dialog>
  );
}
