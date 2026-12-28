import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  Camera,
  Crop as CropIcon,
  Images,
  ZoomIn,
  RotateCcw,
  Check,
} from "lucide-react";
import { art, type Category } from "./catalog";
import {
  centered,
  exportCrop,
  maxZoom,
  paintCrop,
  photoSize,
  transformCrop,
  type Crop,
  type Point,
} from "./crop";
import { decode, normalize } from "./engine";

type Frame = { photo: string; crop: Crop };
// El archivo original solo vive durante la sesión. La biblioteca recibe el recorte.
export type Selection =
  { source: string; framed?: never } | { source: string | File; framed: Frame };

export async function activePhoto(selection: Selection) {
  if (selection.framed) return selection.framed.photo;
  return normalize(selection.source);
}

function gesture(points: Map<number, Point>) {
  const [a, b = a] = points.values();
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

function CropEditor({
  image,
  initial,
  apply,
  cancel,
}: {
  image: HTMLImageElement;
  initial: Crop;
  apply: (framed: Frame) => void;
  cancel: () => void;
}) {
  const zoomId = useId();
  const [crop, setCrop] = useState(initial);
  const canvas = useRef<HTMLCanvasElement>(null);
  const points = useRef(new Map<number, Point>()).current;

  useLayoutEffect(() => {
    paintCrop(canvas.current!, image, crop);
  }, [crop, image]);

  function point(e: PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - box.left) / box.width - 0.5,
      y: (e.clientY - box.top) / box.height - 0.5,
    };
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (!points.has(e.pointerId)) return;
    const before = gesture(points);
    points.set(e.pointerId, point(e));
    const after = gesture(points);
    const scale = before.distance ? after.distance / before.distance : 1;
    setCrop((prev) =>
      transformCrop(
        image,
        prev,
        prev.zoom * scale,
        before.center,
        after.center,
      ),
    );
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    points.delete(e.pointerId);
  }
  return (
    <div className="setup editor">
      <div className="crop-area">
        <canvas
          ref={canvas}
          width={photoSize}
          height={photoSize}
          tabIndex={0}
          aria-label="Encuadre de la foto"
          onPointerDown={(e) => {
            if (e.button !== 0 || points.size >= 2) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            points.set(e.pointerId, point(e));
          }}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
          onKeyDown={(e) => {
            const x =
              e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
            const y = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
            if (x || y) {
              e.preventDefault();
              setCrop(
                transformCrop(image, crop, crop.zoom, centered, {
                  x: x / 30,
                  y: y / 30,
                }),
              );
            }
          }}
        />
        <div className="thirds" aria-hidden="true" />
      </div>
      <div className="tools">
        <p className="instruction">Mueve y amplía tu foto para encuadrarla</p>
        <div className="row zoom">
          <label htmlFor={zoomId}>
            <ZoomIn />
            Zoom
          </label>
          <button onClick={() => setCrop(centered)}>
            <RotateCcw />
            Centrar
          </button>
        </div>
        <input
          id={zoomId}
          className="zoom-slider"
          type="range"
          min="1"
          max={maxZoom}
          step="0.01"
          value={crop.zoom}
          onChange={(e) => setCrop(transformCrop(image, crop, +e.target.value))}
        />
        <button
          className="primary"
          onClick={() => apply({ photo: exportCrop(image, crop), crop })}
        >
          Continuar <ArrowRight />
        </button>
        <button className="secondary" onClick={cancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

export function Photo({
  cat,
  selection,
  set,
  children,
  showTitle,
}: {
  cat: Category;
  selection: Selection;
  set: (s: Selection) => void;
  children?: ReactNode;
  showTitle?: boolean;
}) {
  const [error, msg] = useState("");
  const [replace, setReplace] = useState(false);
  const [loading, load] = useState(false);
  const [edit, editPhoto] = useState<{
    image: HTMLImageElement;
    source: string | File;
  }>();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const sample = art(cat),
    sketch = art(cat, "sketch");
  const { source, framed } = selection;
  const ready = !!framed && !replace && showTitle;
  async function start(original: string | File) {
    msg("");
    load(true);
    const url =
      typeof original === "string" ? original : URL.createObjectURL(original);
    try {
      editPhoto({ image: await decode(url), source: original });
    } catch {
      msg("No se pudo abrir la foto. Prueba con otra.");
    } finally {
      if (typeof original !== "string") URL.revokeObjectURL(url);
      load(false);
    }
  }
  if (edit)
    return (
      <>
        {showTitle && <h1>Encuadra tu foto</h1>}
        <CropEditor
          image={edit.image}
          initial={source === edit.source && framed ? framed.crop : centered}
          cancel={() => editPhoto(undefined)}
          apply={(result) => {
            set({ source: edit.source, framed: result });
            setReplace(false);
            editPhoto(undefined);
          }}
        />
      </>
    );
  return (
    <>
      {showTitle && <h1>{ready ? "Tu foto está lista" : "Elige tu foto"}</h1>}
      <fieldset className="setup" disabled={loading}>
        <div className="sample">
          <img src={framed ? framed.photo : source} alt={cat.name} />
          {showTitle && <span className="subject">{cat.name}</span>}
          <button className="adjust" onClick={() => start(source)}>
            <CropIcon />
            {framed ? "Volver a encuadrar" : "Encuadrar"}
          </button>
        </div>
        <div className="tools">
          {ready ? (
            <button className="replace" onClick={() => setReplace(true)}>
              <Images /> Elegir otra foto
            </button>
          ) : (
            <>
              <div className="actions upload">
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
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void start(file);
                      }}
                    />
                    <button onClick={() => inputs.current[i]?.click()}>
                      {i ? <Camera /> : <Images />}
                      {name}
                    </button>
                  </div>
                ))}
              </div>
              {error && <p role="alert">{error}</p>}
              <p className="or">O usa un ejemplo</p>
              <div className="actions examples">
                {[sample, sketch].map((s, i) => (
                  <button
                    key={s}
                    aria-pressed={source === s}
                    onClick={() => {
                      msg("");
                      set({ source: s });
                    }}
                  >
                    <img src={s} alt="" />
                    {i ? "Ilustración" : "Foto de ejemplo"}
                    {source === s && <Check />}
                  </button>
                ))}
              </div>
            </>
          )}
          {children}
        </div>
      </fieldset>
    </>
  );
}
