import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Camera,
  Upload,
  X,
  ChevronLeft,
  ChevronRight,
  GalleryVerticalEnd,
  Blend,
  Check,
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
export function Viewer({ drawing: d }: { drawing: Drawing }) {
  const [step, set] = useState(1),
    [scroll, toggle] = useState(false),
    [compare, show] = useState(false),
    [opacity, adjust] = useState(50);
  const cat = categories.find((c) => c.id === d.cat)!;
  return (
    <div className="viewer">
      <h1>{cat.name}</h1>
      <p>{d.source}</p>
      <div className="actions">
        <button aria-pressed={scroll} onClick={() => toggle(!scroll)}>
          <GalleryVerticalEnd />
          Vista vertical (Scroll)
        </button>
        <button aria-pressed={compare} onClick={() => show(!compare)}>
          <Blend />
          Comparar con foto
        </button>
      </div>
      {compare && (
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
      {!scroll && <Slider step={step} set={set} />}
      {d.frames.map(
        (f, i) =>
          (scroll || step === i + 1) && (
            <figure key={i}>
              <figcaption>
                {scroll && <strong>Paso {i + 1} de 9 · </strong>}
                {cat.steps[i]}
              </figcaption>
              <div className="sheet">
                <img src={f} alt={"Dibujo del paso " + (i + 1)} />
                {compare && (
                  <img
                    className="overlay"
                    style={{ opacity: opacity / 100 }}
                    src={d.photo}
                    alt="Foto original"
                  />
                )}
              </div>
            </figure>
          ),
      )}
    </div>
  );
}
