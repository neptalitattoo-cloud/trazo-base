import type { CSSProperties } from "react";
import type { Crop } from "./crop";
import { referenceStyle, type TraceSource } from "./tracing";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Scan,
  Check,
  PencilLine,
} from "lucide-react";
import type { useSurface } from "./ar/useSurface";
import type { SurfaceMode } from "./ar/surfaceTracker";

export function TraceSteps({
  source,
  setStep,
  compact,
}: {
  source: TraceSource;
  setStep: (step: number) => void;
  compact: boolean;
}) {
  const { step, frames } = source;
  if (frames.length !== 9) return null;
  return (
    <div className="trace-steps" role="group" aria-label="Pasos del calco">
      <button
        aria-label="Paso anterior"
        disabled={step === 1}
        onClick={() => setStep(step - 1)}
      >
        <ChevronLeft />
      </button>
      <strong aria-live="polite">Paso {step} / 9</strong>
      <button
        aria-label="Paso siguiente"
        disabled={step === 9}
        onClick={() => setStep(step + 1)}
      >
        <ChevronRight />
      </button>
      {!compact && (
        <div className="trace-dots">
          {frames.map((_, i) => (
            <button
              key={i}
              aria-label={"Ir al paso " + (i + 1)}
              aria-current={step === i + 1 ? "step" : undefined}
              onClick={() => setStep(i + 1)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

type Surface = ReturnType<typeof useSurface>;

export function SurfaceControls({
  surface,
  mode,
  change,
}: {
  surface: Surface;
  mode: SurfaceMode | null;
  change: (mode: SurfaceMode | null) => void;
}) {
  return (
    <>
      <div
        className="surface-modes"
        role="group"
        aria-label="Anclaje de cámara"
      >
        {(
          [
            [null, "Libre"],
            ["paper", "Hoja blanca"],
            ["marks", "Marcar área"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={label}
            aria-pressed={mode === value}
            onClick={() => change(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {!mode ? (
        <p className="trace-tip">
          Apoya el teléfono sobre un vaso, libros o trípode para calcar sobre el
          papel
        </p>
      ) : (
        <div className="surface-actions">
          <SurfaceStatus surface={surface} />
          {mode === "marks" && surface.plane && (
            <button onClick={surface.editCorners} aria-label="Editar esquinas">
              <PencilLine />
              Editar
            </button>
          )}
          <button onClick={surface.reset}>
            <RotateCcw />
            Recalibrar
          </button>
        </div>
      )}
    </>
  );
}

export function SurfaceStatus({ surface: s }: { surface: Surface }) {
  const text = s.failure
    ? "Usa el modo libre"
    : s.marking
      ? `Toca 4 esquinas (${s.points.length}/4)`
      : {
          anchored: "Anclado",
          holding: "Sujetando última posición",
          searching: s.recovering ? "Buscando el anclaje…" : "Buscando hoja…",
          untextured: "Sin contraste · Área fija",
        }[s.status];
  return (
    <span
      className="surface-status"
      role="status"
      data-state={s.marking ? "searching" : s.status}
    >
      {text}
    </span>
  );
}

export function Corners({ surface: s }: { surface: Surface }) {
  return (
    <>
      <svg className="surface-guide" aria-hidden="true">
        <polygon points={s.outline.map((p) => p.x + "," + p.y).join(" ")} />
      </svg>
      {s.points.map(({ x, y }, i) => (
        <button
          key={i}
          type="button"
          className="surface-corner"
          aria-label={"Esquina " + (i + 1)}
          style={{ left: x, top: y }}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              s.putPoint(e.clientX, e.clientY, i);
          }}
          onKeyDown={(e) => {
            if (!e.key.startsWith("Arrow")) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            s.putPoint(
              r.left +
                r.width / 2 +
                Number(e.key === "ArrowRight") -
                Number(e.key === "ArrowLeft"),
              r.top +
                r.height / 2 +
                Number(e.key === "ArrowDown") -
                Number(e.key === "ArrowUp"),
              i,
            );
          }}
        >
          {i + 1}
        </button>
      ))}
    </>
  );
}

export function Calibration({ surface: s }: { surface: Surface }) {
  return (
    <div className="surface-help">
      <Scan />
      <div>
        <strong>
          {s.failure
            ? "No se puede leer el vídeo"
            : s.recovering
              ? "Vuelve a encuadrar la superficie"
              : s.marking
                ? "Delimita el dibujo"
                : "Encuadra la hoja completa"}
        </strong>
        <p>
          {s.failure
            ? "Cambia a Libre para ajustar el dibujo a mano."
            : s.recovering
              ? "Muestra otra vez las esquinas y los detalles que rodean el dibujo. Si todas las esquinas son iguales, añade una marca junto a una y pulsa Recalibrar."
              : !s.marking
                ? "Deja visibles las cuatro esquinas. Usa un fondo que contraste y coloca una marca junto a una esquina para reconocer los giros."
                : s.points.length === 4
                  ? s.valid
                    ? "Arrastra cada esquina hasta una marca visible. Sin marcas ni textura, la cámara no puede seguir el área."
                    : "Separa las esquinas para formar un cuadrilátero."
                  : "Dibuja 4 cruces o toca 4 detalles visibles. Añade un punto junto a una cruz para distinguir los giros. Sin marcas ni textura, la cámara no puede seguir la hoja."}
        </p>
      </div>
      {s.marking && s.points.length === 4 && (
        <button className="primary" disabled={!s.valid} onClick={s.fix}>
          <Check />
          Fijar área
        </button>
      )}
    </div>
  );
}

export function TraceArtwork({
  source,
  position,
  angle,
  flipped,
  opacity,
  projection,
}: {
  source: TraceSource;
  position: Crop;
  angle: number;
  flipped: boolean;
  opacity: number;
  projection?: CSSProperties;
}) {
  return (
    <div
      className={projection ? "trace-plane projected" : "trace-plane"}
      style={projection}
    >
      <img
        src={source.frames[source.step - 1]}
        draggable={false}
        alt="Plantilla para calcar"
        style={referenceStyle(position, angle, flipped, opacity)}
      />
    </div>
  );
}
