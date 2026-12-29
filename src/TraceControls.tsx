import { useEffect, useRef, useState, type CSSProperties } from "react";
import { traceTip } from "./catalog";
import type { Crop } from "./crop";
import { removePaper, referenceStyle, type TraceSource } from "./tracing";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Scan,
  Check,
  PencilLine,
  LockKeyholeOpen,
  ArrowLeftRight,
  Eye,
  EyeOff,
  Image as Drawing,
  Camera,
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
  const [tips, showTips] = useState(true);
  if (frames.length !== 9) return null;
  return (
    <>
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
      {!compact && (
        <button
          className="step-tip"
          aria-expanded={tips}
          title={tips ? "Ocultar consejos" : "Mostrar consejos"}
          onClick={() => showTips(!tips)}
        >
          {tips ? traceTip(step, source.style) : "Mostrar consejos"}
        </button>
      )}
    </>
  );
}

type Surface = ReturnType<typeof useSurface>;

export function SurfaceControls({
  surface,
  mode,
  change,
  compact,
  dismiss,
}: {
  surface: Surface;
  mode: SurfaceMode | null;
  change: (mode: SurfaceMode | null) => void;
  compact?: boolean;
  dismiss?: () => void;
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
            onClick={() => {
              change(value);
              dismiss?.();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {!mode ? (
        !compact && (
          <p className="trace-tip">
            Apoya el móvil a 25–30 cm del papel para que no enfoque tu mano.
            Cuando veas bien el dibujo, toca «Bloquear posición».
          </p>
        )
      ) : (
        <div className="surface-actions">
          <SurfaceStatus surface={surface} />
          {surface.uncertain && (
            <button onClick={surface.turnAround}>Girar 180°</button>
          )}
          {mode === "marks" && surface.plane && (
            <button
              onClick={() => {
                surface.editCorners();
                dismiss?.();
              }}
              aria-label="Editar esquinas"
            >
              <PencilLine />
              {compact ? "Editar esquinas" : "Editar"}
            </button>
          )}
          <button
            onClick={() => {
              surface.reset();
              dismiss?.();
            }}
          >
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

export function CompactHelp({
  surface: s,
  locked,
}: {
  surface: Surface;
  locked?: boolean;
}) {
  if (s.plane && !s.uncertain) return null;
  if (s.marking && locked)
    return (
      <div className="compact-help">
        Desbloquea la pantalla para marcar las esquinas.
      </div>
    );
  return (
    <div className="compact-help">
      {s.uncertain ? (
        <button onClick={s.turnAround}>Girar 180°</button>
      ) : (
        <>
          {s.failure
            ? "No se puede leer el vídeo"
            : s.marking
              ? "Marca las cuatro esquinas"
              : "Enseña las cuatro esquinas"}
          {s.marking && s.valid ? (
            <button onClick={s.fix}>Fijar área</button>
          ) : (
            <button onClick={s.reset}>Recalibrar</button>
          )}
        </>
      )}
    </div>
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
  screen,
  camera,
}: {
  source: TraceSource;
  position: Crop;
  angle: number;
  flipped: boolean;
  opacity: number;
  projection?: CSSProperties;
  screen?: CSSProperties;
  camera?: boolean;
}) {
  const src = source.frames[source.step - 1];
  const drawing = camera && source.frames.length === 9;
  const [ink, setInk] = useState<{ src: string; url: string }>();
  useEffect(() => {
    setInk(undefined);
    if (!drawing) return;
    let active = true;
    let url = "";
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      removePaper(pixels.data);
      ctx.putImageData(pixels, 0, 0);
      canvas.toBlob((blob) => {
        if (!active || !blob) return;
        url = URL.createObjectURL(blob);
        setInk({ src, url });
      });
    };
    img.src = src;
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [drawing, src]);
  const transparent = drawing && ink?.src === src ? ink.url : null;
  return (
    <div
      className={
        "trace-plane" +
        (projection ? " projected" : "") +
        (drawing && !transparent ? " blend" : "")
      }
      style={projection ?? screen}
    >
      <img
        src={transparent || src}
        draggable={false}
        alt="Plantilla para calcar"
        style={referenceStyle(position, angle, flipped, opacity)}
      />
    </div>
  );
}

export function Unlock({
  unlock,
  left,
  move,
  minimize,
}: {
  unlock: () => void;
  left: boolean;
  move: () => void;
  minimize?: () => void;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  function cancel() {
    clearTimeout(timer.current);
    setHolding(false);
  }
  useEffect(() => {
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", cancel);
      clearTimeout(timer.current);
    };
  }, []);
  return (
    <div className={"unlock-bar" + (left ? " left" : "")}>
      <button
        className="unlock"
        autoFocus
        aria-label="Desbloquear"
        aria-description="Mantén pulsado un segundo o usa Intro o la barra espaciadora."
        data-holding={holding}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setHolding(true);
          timer.current = window.setTimeout(unlock, 1000);
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onBlur={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          if (e.detail === 0) unlock();
        }}
      >
        <LockKeyholeOpen /> Mantén para desbloquear
      </button>
      <button
        aria-label={"Mover a la " + (left ? "derecha" : "izquierda")}
        onClick={move}
      >
        <ArrowLeftRight />
      </button>
      {minimize && (
        <button
          aria-label="Solo grabación"
          title="Solo grabación"
          aria-description="Toca el fondo para recuperar los controles."
          onClick={minimize}
        >
          <EyeOff />
        </button>
      )}
    </div>
  );
}

export function DrawingView({
  solo,
  toggle,
}: {
  solo: boolean;
  toggle: () => void;
}) {
  return (
    <button
      className="solo-drawing"
      aria-pressed={solo}
      aria-label={solo ? "Volver a la cámara" : "Solo dibujo"}
      title={solo ? "Volver a la cámara" : "Solo dibujo"}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={toggle}
    >
      {solo ? <Camera /> : <Drawing />}
      <span>{solo ? "Ver cámara" : "Solo dibujo"}</span>
    </button>
  );
}

export function Peek({ set }: { set: (value: boolean) => void }) {
  const hint = "Mantén pulsado para ver tu papel";
  useEffect(() => {
    const end = () => set(false);
    window.addEventListener("blur", end);
    document.addEventListener("visibilitychange", end);
    return () => {
      end();
      window.removeEventListener("blur", end);
      document.removeEventListener("visibilitychange", end);
    };
  }, [set]);
  return (
    <button
      className="trace-peek"
      aria-label={hint}
      title={hint}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      }}
      onPointerCancel={() => set(false)}
      onPointerUp={() => set(false)}
      onLostPointerCapture={() => set(false)}
      onBlur={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === " " || e.key === "Enter") set(true);
      }}
      onKeyUp={() => set(false)}
    >
      <Eye />{" "}
      <span>
        Ver papel<small>Mantén pulsado</small>
      </span>
    </button>
  );
}
