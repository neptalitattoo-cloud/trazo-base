import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FlipHorizontal,
  Grid3X3,
  LockKeyholeOpen,
  Maximize,
  Move,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  ScanLine,
} from "lucide-react";
import { transformReference, type Crop } from "./crop";
import { readInclination } from "./inclination";
import { nudge, type Framing } from "./tracing";

function Range({
  label,
  min,
  max,
  value,
  set,
  disabled,
  unit = "%",
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  disabled?: boolean;
  unit?: string;
  set: (value: number) => void;
}) {
  const display = value + unit;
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

type SetPosition = Dispatch<SetStateAction<Crop>>;
export function Nudge({
  setPosition,
  disabled,
}: {
  setPosition: SetPosition;
  disabled: boolean;
}) {
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => {
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", cancel);
    return () => {
      cancel();
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", cancel);
    };
  }, [disabled]);
  return (
    <div role="group" aria-label="Mover dibujo" className="nudge">
      {(
        [
          ["a la izquierda", ArrowLeft, -1, 0],
          ["arriba", ArrowUp, 0, -1],
          ["abajo", ArrowDown, 0, 1],
          ["a la derecha", ArrowRight, 1, 0],
        ] as const
      ).map(([label, Icon, dx, dy]) => {
        const step = () => setPosition((previous) => nudge(previous, dx, dy));
        return (
          <button
            key={label}
            aria-label={"Mover " + label}
            disabled={disabled}
            onPointerDown={(e) => {
              if (disabled || e.button !== 0 || !e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              cancel();
              step();
              const repeat = () => {
                step();
                timer.current = window.setTimeout(repeat, 85);
              };
              timer.current = window.setTimeout(repeat, 400);
            }}
            onPointerUp={cancel}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              if (!e.detail) step();
            }}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}

function Perspective({
  tilt,
  set,
  disabled,
}: {
  tilt: number;
  set: (v: number) => void;
  disabled: boolean;
}) {
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), [disabled]);
  async function measure() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setMessage("Midiendo la inclinación…");
    const result = await readInclination(controller.signal).catch(() => null);
    if (controller.signal.aborted) return;
    if (result === null) {
      setMessage("No se pudo leer el sensor. Ajusta la inclinación a mano.");
      return;
    }
    setMessage("");
    set(result);
  }
  return (
    <div className="perspective">
      <Range
        label="Inclinación"
        unit="°"
        min={-45}
        max={45}
        value={tilt}
        disabled={disabled}
        set={(v) => {
          request.current?.abort();
          setMessage("");
          set(v);
        }}
      />
      <button onClick={measure} disabled={disabled}>
        <Smartphone />
        Usar inclinación del teléfono
      </button>
      <p role="status">
        {message ||
          "Para alinear las cuatro esquinas, usa Hoja blanca o Marcar área."}
      </p>
    </div>
  );
}

export function ZoomChoices({
  camera,
  value,
  disabled,
  set,
}: {
  camera: boolean;
  value: number;
  disabled: boolean;
  set: (value: number) => void;
}) {
  return (
    <div
      className="trace-zoom"
      role="group"
      aria-label={camera ? "Zoom de cámara" : "Zoom del dibujo"}
    >
      {[0.5, 1, 2].map((zoom) => (
        <button
          key={zoom}
          disabled={disabled}
          aria-pressed={zoom === value}
          onClick={() => set(zoom)}
        >
          {zoom === 0.5 ? "0,5" : zoom}x
        </button>
      ))}
    </div>
  );
}

export function TraceAdjustments({
  framing,
  camera,
  anchored,
  expanded,
  fixed,
  setFixed,
  adjust,
  setPosition,
  reset,
  expand,
  lock,
}: {
  framing: Framing;
  camera: boolean;
  anchored: boolean;
  expanded: boolean;
  fixed: boolean;
  setFixed: (value: boolean) => void;
  adjust: (value: Partial<Framing>) => void;
  setPosition: SetPosition;
  reset: () => void;
  expand: () => void;
  lock?: React.ReactNode;
}) {
  const { position, angle, flipped, opacity, zoom, grid, tilt } = framing;
  const [adjusting, setAdjusting] = useState(false);
  const [perspective, setPerspective] = useState(false);
  const setScale = (scale: number) =>
    setPosition(transformReference(position, scale));
  return (
    <>
      <div className="trace-sliders">
        {camera && !anchored && perspective ? (
          <Perspective
            tilt={tilt}
            set={(tilt) => adjust({ tilt })}
            disabled={fixed}
          />
        ) : (
          <>
            <Range
              label="Opacidad"
              min={10}
              max={100}
              value={opacity}
              set={(opacity) => adjust({ opacity })}
            />
            {(!anchored || adjusting || expanded) && (
              <>
                <Range
                  label="Escala"
                  min={50}
                  max={200}
                  value={Math.round(position.zoom * 100)}
                  disabled={fixed}
                  set={(v) => setScale(v / 100)}
                />
                <Range
                  label="Girar"
                  min={-180}
                  max={180}
                  unit="°"
                  value={angle}
                  disabled={fixed}
                  set={(angle) => adjust({ angle })}
                />
              </>
            )}
          </>
        )}
      </div>
      <div className="trace-fine">
        {(camera || expanded) && (
          <ZoomChoices
            camera={camera}
            value={camera ? zoom : position.zoom}
            disabled={fixed}
            set={(value) =>
              camera ? adjust({ zoom: value }) : setScale(value)
            }
          />
        )}
        <Nudge setPosition={setPosition} disabled={fixed} />
      </div>
      <div className="trace-actions">
        {anchored && !expanded && (
          <button
            aria-label="Ajustar encuadre"
            aria-expanded={adjusting}
            disabled={fixed}
            onClick={() => setAdjusting(!adjusting)}
          >
            <SlidersHorizontal /> Ajustar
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
          !anchored && (
            <button
              aria-expanded={perspective}
              disabled={fixed && !perspective}
              onClick={() => setPerspective(!perspective)}
            >
              <ScanLine />
              Perspectiva
            </button>
          )
        ) : (
          <button aria-pressed={grid} onClick={() => adjust({ grid: !grid })}>
            <Grid3X3 />
            Cuadrícula
          </button>
        )}
        {!expanded && (
          <button onClick={expand}>
            <Maximize />
            Pantalla completa
          </button>
        )}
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
  );
}
