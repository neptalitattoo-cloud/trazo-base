import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  Camera,
  Upload,
  X,
  ChevronLeft,
  ChevronRight,
  GalleryVerticalEnd,
  Check,
  Columns2,
  ImageIcon,
} from "lucide-react";
import { art, type Category, categories } from "./catalog";
import { normalize } from "./engine";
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
    <dialog ref={ref} className={wide ? "wide" : ""} onCancel={close}>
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
export function Photo({
  cat,
  src,
  set,
}: {
  cat: Category;
  src: string;
  set: (s: string) => void;
}) {
  const [error, msg] = useState("");
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  return (
    <div className="photos">
      <div className="sample">
        <img src={src} alt={cat.name} />
        <span>
          <Check size={17} />
          {src === art(cat)
            ? "Ejemplo integrado"
            : src === art(cat, "sketch")
              ? "Ejemplo ilustrado"
              : "Foto propia"}
        </span>
      </div>
      <div className="actions">
        <button aria-pressed={src === art(cat)} onClick={() => set(art(cat))}>
          Foto de ejemplo
        </button>
        <button
          aria-pressed={src === art(cat, "sketch")}
          onClick={() => set(art(cat, "sketch"))}
        >
          Ilustración
        </button>
      </div>
      <div className="actions">
        {["Galería", "Cámara"].map((name, i) => (
          <div key={name}>
            <input
              hidden
              type="file"
              ref={(el) => {
                inputs.current[i] = el;
              }}
              accept="image/*"
              capture={i ? "environment" : undefined}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                e.target.value = "";
                const url = URL.createObjectURL(file);
                try {
                  set(await normalize(url));
                  msg("");
                } catch {
                  msg("No se pudo leer la imagen.");
                } finally {
                  URL.revokeObjectURL(url);
                }
              }}
            />
            <button
              className="outline"
              onClick={() => inputs.current[i]?.click()}
            >
              {i ? <Camera /> : <Upload />}
              {name}
            </button>
          </div>
        ))}
      </div>
      {error}
    </div>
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
function Sheet({
  frame,
  photo,
  step,
  mode,
  opacity,
  peek,
  pos,
  setPos,
}: {
  frame: string;
  photo: string;
  step: number;
  mode: CompareMode;
  opacity: number;
  peek: boolean;
  pos: number;
  setPos: (n: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const box = ref.current!.getBoundingClientRect();
    setPos(
      Math.round(
        Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100)),
      ),
    );
  }
  const wipe = mode === "wipe" && !peek;
  return (
    <div
      ref={ref}
      className={"sheet" + (wipe ? " wiping" : "")}
      onPointerDown={(e) => {
        if (!wipe) return;
        drag.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => {
        if (wipe && drag.current) move(e);
      }}
      onPointerUp={() => (drag.current = false)}
      onPointerCancel={() => (drag.current = false)}
    >
      <img src={frame} alt={"Dibujo del paso " + step} />
      {wipe && (
        <>
          <img
            className="overlay"
            style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
            src={photo}
            alt="Foto original"
          />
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
      {(peek || mode === "overlay") && (
        <img
          className="overlay"
          style={{ opacity: peek ? 1 : opacity / 100 }}
          src={photo}
          alt="Foto original"
        />
      )}
    </div>
  );
}
export function Viewer({ drawing: d }: { drawing: Drawing }) {
  const [step, set] = useState(1),
    [scroll, toggle] = useState(false),
    [mode, setMode] = useState<CompareMode>("none"),
    [opacity, adjust] = useState(50),
    [peek, setPeek] = useState(false),
    [pos, setPos] = useState(50);
  const held = useRef(false),
    pressedAt = useRef(0);
  const cat = categories.find((c) => c.id === d.cat)!;
  const choose = (m: CompareMode) => setMode(mode === m ? "none" : m);
  return (
    <div className="viewer">
      <h1>{cat.name}</h1>
      <p>{d.source}</p>
      <div className="actions compare">
        <button aria-pressed={scroll} onClick={() => toggle(!scroll)}>
          <GalleryVerticalEnd />
          Vista vertical
        </button>
        <button aria-pressed={mode === "wipe"} onClick={() => choose("wipe")}>
          <Columns2 />
          Barrido
        </button>
        <button
          aria-pressed={mode === "overlay" || peek}
          className="hold"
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
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              if (!e.repeat) choose("overlay");
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <ImageIcon />
          Foto original
        </button>
      </div>
      {mode === "overlay" && !peek && (
        <label className="row">
          Opacidad de la foto
          <input
            type="range"
            min="0"
            max="100"
            value={opacity}
            onChange={(e) => adjust(+e.target.value)}
          />
          {opacity}%
        </label>
      )}
      {mode === "wipe" && !peek && (
        <p className="hint">
          Arrastra la línea sobre el dibujo para comparar con la foto original.
        </p>
      )}
      {!scroll && <Slider step={step} set={set} />}
      {d.frames.map(
        (f, i) =>
          (scroll || step === i + 1) && (
            <figure key={i}>
              <figcaption>
                {scroll && <strong>Paso {i + 1} de 9 · </strong>}
                {cat.steps[i]}
              </figcaption>
              <Sheet
                frame={f}
                photo={d.photo}
                step={i + 1}
                mode={mode}
                opacity={opacity}
                peek={peek}
                pos={pos}
                setPos={setPos}
              />
            </figure>
          ),
      )}
    </div>
  );
}
