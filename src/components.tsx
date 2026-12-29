import type { OpenTrace } from "./tracing";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type SetStateAction,
  type ReactNode,
} from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  GalleryVerticalEnd,
  Columns2,
  ImageIcon,
  Move,
  Check,
  RotateCcw,
  ZoomIn,
  Copy,
} from "lucide-react";
import { categoryFor, stepsFor } from "./catalog";
import { centered, transformReference, type Crop } from "./crop";
import { usePhotoGestures } from "./usePhotoGestures";
import type { Drawing } from "./storage";
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? "wide" : ""}
      onCancel={close}
    >
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="Cerrar" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Slider({
  step,
  set,
}: {
  step: number;
  set: (n: number) => void;
}) {
  return (
    <div className="slider">
      <strong>Paso {step} de 9</strong>
      <div className="row">
        <button
          aria-label="Anterior"
          disabled={step === 1}
          onClick={() => set(step - 1)}
        >
          <ChevronLeft />
        </button>
        <input
          type="range"
          aria-label="Paso"
          min="1"
          max="9"
          value={step}
          onChange={(e) => set(+e.target.value)}
        />
        <button
          aria-label="Siguiente"
          disabled={step === 9}
          onClick={() => set(step + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
type CompareMode = "none" | "wipe" | "overlay";
type SetAlignment = Dispatch<SetStateAction<Crop>>;

function PhotoDrag({ update }: { update: SetAlignment }) {
  const gestures = usePhotoGestures(update, transformReference);
  return (
    <div
      className="photo-drag"
      role="group"
      tabIndex={0}
      aria-label="Mover la foto con las flechas del teclado"
      {...gestures}
      onKeyDown={(e) => {
        const x = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        const y = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (!x && !y) return;
        e.preventDefault();
        const unit = (e.shiftKey ? 10 : 1) / e.currentTarget.clientWidth;
        update((prev) =>
          transformReference(prev, prev.zoom, centered, {
            x: x * unit,
            y: y * unit,
          }),
        );
      }}
    />
  );
}

function Sheet({
  frame,
  photo,
  step,
  mode,
  opacity,
  alignment,
  setAlignment,
  pos,
  setPos,
}: {
  frame: string;
  photo: string;
  step: number;
  mode: CompareMode | "adjust" | "peek";
  opacity: number;
  alignment: Crop;
  setAlignment: SetAlignment;
  pos: number;
  setPos: (n: number) => void;
}) {
  const { x, y, zoom } = alignment;
  const wipe = mode === "wipe";
  const touchStart = useRef<number | null>(null);
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (
      !wipe ||
      !e.isPrimary ||
      !e.currentTarget.hasPointerCapture(e.pointerId)
    )
      return;
    // Un desplazamiento vertical de la página no debe recolocar la cortina.
    if (touchStart.current !== null) {
      if (
        e.type !== "pointerup" &&
        Math.abs(e.clientX - touchStart.current) < 5
      )
        return;
      touchStart.current = null;
    }
    const box = e.currentTarget.getBoundingClientRect();
    setPos(
      Math.round(
        Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100)),
      ),
    );
  }
  return (
    <div
      className={
        "sheet" + (wipe ? " wiping" : mode === "adjust" ? " adjusting" : "")
      }
      onPointerDown={(e) => {
        if (!wipe || !e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        touchStart.current = e.pointerType === "touch" ? e.clientX : null;
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={move}
    >
      <img src={frame} alt={"Dibujo del paso " + step} />
      {mode !== "none" && (
        // La cortina recorta el marco fijo, no la imagen que se mueve dentro.
        <div
          className="overlay"
          style={{
            clipPath: wipe ? `inset(0 ${100 - pos}% 0 0)` : undefined,
            background: wipe || mode === "peek" ? "white" : undefined,
          }}
        >
          <img
            style={{
              opacity:
                mode === "adjust"
                  ? 0.4
                  : mode === "overlay"
                    ? opacity / 100
                    : 1,
              transform: `translate(${x * 100}%, ${y * 100}%) scale(${zoom})`,
            }}
            src={photo}
            alt="Foto original"
            draggable={false}
          />
        </div>
      )}
      {mode === "adjust" && <PhotoDrag update={setAlignment} />}
      {wipe && (
        <>
          <div
            className="wipe"
            style={{ left: pos + "%" }}
            role="slider"
            tabIndex={0}
            aria-label="Barrido de comparación"
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pos}
            aria-valuetext={pos + " % foto original"}
            onKeyDown={(e) => {
              const d =
                e.key === "ArrowLeft" || e.key === "ArrowDown"
                  ? -5
                  : e.key === "ArrowRight" || e.key === "ArrowUp"
                    ? 5
                    : 0;
              if (d) {
                e.preventDefault();
                setPos(Math.min(100, Math.max(0, pos + d)));
              } else if (e.key === "Home") setPos(0);
              else if (e.key === "End") setPos(100);
            }}
          >
            <span aria-hidden="true">
              <ChevronLeft />
              <ChevronRight />
            </span>
          </div>
          <span className="tag left" aria-hidden="true">
            Foto
          </span>
          <span className="tag right" aria-hidden="true">
            Dibujo
          </span>
        </>
      )}
    </div>
  );
}
export function Viewer({
  drawing: d,
  trace,
}: {
  drawing: Drawing;
  trace: OpenTrace;
}) {
  const [step, set] = useState(1),
    [scroll, toggle] = useState(false),
    [mode, setMode] = useState<CompareMode>("none"),
    [opacity, adjust] = useState(50),
    [peek, setPeek] = useState(false),
    [pos, setPos] = useState(50),
    [adjusting, setAdjusting] = useState(false),
    [alignment, setAlignment] = useState(centered);
  // Al ajustar se trabaja en un paso y al terminar se recupera la vista anterior.
  const vertical = scroll && !adjusting;
  const zoom = Math.round(alignment.zoom * 100);
  const held = useRef(false),
    pressedAt = useRef(0);
  const tips = stepsFor(categoryFor(d.cat), d.style);
  const traceStep = (step: number) =>
    trace({
      frames: d.frames,
      step,
      style: d.style,
      id: d.id ? "dibujo-" + d.id : "plantilla-" + d.cat,
    });
  const choose = (m: CompareMode) => setMode(mode === m ? "none" : m);
  return (
    <div className={"viewer" + (vertical ? " vertical" : "")}>
      <h1>{adjusting ? "Ajustar foto" : "Dibuja paso a paso"}</h1>
      {adjusting ? (
        <div
          className="comparison alignment"
          role="group"
          aria-label="Ajustar foto"
        >
          <label className="row">
            <ZoomIn />
            Zoom
            <input
              type="range"
              aria-label="Zoom"
              aria-valuetext={zoom + " %"}
              min="50"
              max="200"
              value={zoom}
              onChange={(e) =>
                setAlignment(
                  transformReference(alignment, +e.target.value / 100),
                )
              }
            />
            <strong>{zoom}%</strong>
          </label>
          <div className="row">
            <button
              title="Volver al centro y al 100 %"
              onClick={() => setAlignment(centered)}
            >
              <RotateCcw /> Centrar
            </button>
            <button className="primary" onClick={() => setAdjusting(false)}>
              <Check /> Listo
            </button>
          </div>
        </div>
      ) : (
        <div className="comparison">
          <div className="actions compare">
            <button aria-pressed={scroll} onClick={() => toggle(!scroll)}>
              <GalleryVerticalEnd />
              Vista vertical
            </button>
            <button
              aria-pressed={mode === "wipe"}
              onClick={() => choose("wipe")}
            >
              <Columns2 />
              Barrido
            </button>
            <button
              aria-pressed={mode === "overlay" || peek}
              className="hold"
              title="Mantén pulsado para ver la foto completa"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                held.current = true;
                pressedAt.current = e.timeStamp;
                setPeek(true);
              }}
              onPointerUp={(e) => {
                if (!held.current) return;
                held.current = false;
                setPeek(false);
                // Pulsación corta: activa o desactiva la foto superpuesta.
                // Mantener pulsado: solo muestra la foto mientras se presiona.
                if (e.timeStamp - pressedAt.current < 400) choose("overlay");
              }}
              onPointerCancel={() => {
                held.current = false;
                setPeek(false);
              }}
              onClick={(e) => {
                // El teclado y los lectores de pantalla activan un clic sin puntero.
                if (e.detail === 0) choose("overlay");
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <ImageIcon />
              Foto original
            </button>
            {!vertical && (
              <button className="trace-step" onClick={() => traceStep(step)}>
                <Copy />
                Calcar
              </button>
            )}
          </div>
          {mode !== "none" && (
            <div className="row compare-tools">
              {mode === "overlay" ? (
                <label className="opacity">
                  Opacidad
                  <input
                    type="range"
                    aria-label="Opacidad de la foto"
                    min="0"
                    max="100"
                    value={opacity}
                    onChange={(e) => adjust(+e.target.value)}
                  />
                  {opacity}%
                </label>
              ) : (
                <p className="hint">Arrastra la línea para comparar.</p>
              )}
              <button
                className="align-photo"
                disabled={peek}
                onClick={() => setAdjusting(true)}
              >
                <Move /> Ajustar foto
              </button>
            </div>
          )}
        </div>
      )}
      {!vertical && <Slider step={step} set={set} />}
      {d.frames.map(
        (f, i) =>
          (vertical || step === i + 1) && (
            <figure key={i}>
              <figcaption>
                {vertical && <strong>Paso {i + 1} de 9 · </strong>}
                {adjusting
                  ? "Arrastra la foto para moverla. Pellizca para cambiar el tamaño."
                  : tips[i]}
              </figcaption>
              <Sheet
                frame={f}
                photo={d.photo}
                step={i + 1}
                mode={adjusting ? "adjust" : peek ? "peek" : mode}
                opacity={opacity}
                alignment={alignment}
                setAlignment={setAlignment}
                pos={pos}
                setPos={setPos}
              />
              {vertical && (
                <button className="trace-step" onClick={() => traceStep(i + 1)}>
                  <Copy />
                  Calcar
                </button>
              )}
            </figure>
          ),
      )}
    </div>
  );
}
