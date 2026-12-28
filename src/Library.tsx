import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Copy,
  Images,
  Layers,
  PencilLine,
  Trash2,
} from "lucide-react";
import { art, categories, categoryFor, type Category } from "./catalog";
import { practiceFrames, previewAt } from "./practice";
import { Modal } from "./components";
import { all, removeDrawing, type Drawing } from "./storage";

function usePreviewMotion() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setEnabled(!motion.matches && !document.hidden);
    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return enabled;
}

function Preview({
  cat,
  index,
  active,
}: {
  cat: Category;
  index: number;
  active: boolean;
}) {
  const [preview, setPreview] = useState<{ step: number; src: string }>();

  useEffect(() => {
    if (!active) return;
    let mounted = true;
    let timer: number;
    practiceFrames(cat).then(
      (frames) => {
        if (!mounted) return;
        function tick() {
          // Reparte los ejemplos por la secuencia para mostrar varias fases a la vez.
          const { step, delay } = previewAt(
            performance.now() + 7200 + index * 1590,
          );
          setPreview({ step, src: frames[step - 1] });
          timer = window.setTimeout(tick, delay + 1);
        }
        tick();
      },
      () => {
        /* Si la plantilla no se pudo preparar, se mantiene la ilustración. */
      },
    );
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [cat, index, active]);

  const current = active ? preview : undefined;
  return (
    <div className="art">
      <img className="sketch" src={current?.src ?? art(cat, "sketch")} alt="" />
      <img
        className="reference"
        src={art(cat)}
        alt={"Referencia de " + cat.name}
      />
      <span className="step-badge">Paso {current?.step ?? 9}</span>
    </div>
  );
}

export function Home({
  select,
  trace,
  active,
}: {
  select: (cat: Category) => void;
  trace: () => void;
  active: boolean;
}) {
  const animated = usePreviewMotion();
  return (
    <>
      <div className="hero">
        <h1>
          ¿Qué quieres{" "}
          <span>
            dibujar?
            <svg
              viewBox="0 0 210 14"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M4 11Q94 -3 205 8Q104 5 28 13" fill="currentColor" />
            </svg>
          </span>
        </h1>
      </div>
      <button className="trace-invite" onClick={trace} aria-label="Modo calco">
        <span className="layers-icon">
          <Copy />
          <PencilLine />
        </span>
        <span>
          Modo calco <em>Gratis</em>
          <small>Calca una foto o una plantilla.</small>
        </span>
        <ArrowRight />
      </button>
      <section className="grid" aria-label="Elige un tema">
        {categories.map((c, i) => (
          <button
            className={"card " + c.id}
            aria-label={c.name}
            onClick={() => select(c)}
            key={c.id}
          >
            <Preview cat={c} index={i} active={active && animated} />
            <div className="caption">
              <div>
                {c.name}
                <small>{c.detail}</small>
              </div>
              <ChevronRight />
            </div>
          </button>
        ))}
      </section>
    </>
  );
}

function Saved({
  open,
  home,
}: {
  open: (drawing: Drawing) => void;
  home: () => void;
}) {
  const [drawings, setDrawings] = useState<Drawing[]>();
  const [target, setTarget] = useState<Drawing>();
  const [error, setError] = useState("");
  useEffect(() => {
    all().then(setDrawings, () =>
      setError("No se pudieron leer tus dibujos. Vuelve a abrir la galería."),
    );
  }, []);
  function close() {
    setTarget(undefined);
    setError("");
  }
  async function remove(drawing: Drawing) {
    try {
      await removeDrawing(drawing.id);
      setDrawings((list) => list?.filter((item) => item.id !== drawing.id));
      setTarget(undefined);
    } catch {
      setError("No se pudo eliminar el dibujo. Vuelve a intentarlo.");
    }
  }
  if (!drawings)
    return error ? <p role="alert">{error}</p> : <p>Cargando tus dibujos…</p>;
  if (!drawings.length)
    return (
      <div className="empty">
        <Images />
        <h2>Tu primer dibujo te espera</h2>
        <p>
          Los dibujos que crees con tus fotos o con los ejemplos se guardarán
          aquí, en este dispositivo.
        </p>
        <button className="primary" onClick={home}>
          Ir a Inicio <ArrowRight />
        </button>
      </div>
    );
  return (
    <section className="saved-grid">
      {drawings.map((d) => {
        const name = categoryFor(d.cat).name;
        const date = new Date(d.id).toLocaleDateString("es", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
        return (
          <article className="card saved" key={d.id}>
            <button
              onClick={() => open(d)}
              aria-label={`Abrir ${name}, ${date}`}
            >
              <img src={d.frames[8]} alt="" loading="lazy" />
              <span>
                {name}
                <small>{date}</small>
              </span>
            </button>
            <button
              className="delete"
              aria-label={`Eliminar ${name}, ${date}`}
              onClick={() => setTarget(d)}
            >
              <Trash2 />
            </button>
          </article>
        );
      })}
      {target && (
        <Modal title="¿Eliminar este dibujo?" close={close}>
          <p>
            Se borrarán la foto y los nueve pasos de este dibujo en tu
            dispositivo.
          </p>
          <div className="actions">
            <button onClick={close}>Cancelar</button>
            <button className="danger" onClick={() => remove(target)}>
              Eliminar
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </section>
  );
}

export function Gallery({
  home,
  open,
  trace,
  saved,
  switchTab,
}: {
  home: () => void;
  open: (drawing: Drawing) => void;
  trace: (src: string) => void;
  saved: boolean;
  switchTab: (saved: boolean) => void;
}) {
  const [loading, setLoading] = useState<Category>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!loading) return;
    let active = true;
    const cat = loading;
    practiceFrames(cat).then(
      (frames) => {
        if (active)
          open({
            id: 0,
            cat: cat.id,
            frames,
            photo: art(cat),
            source: "Plantilla",
          });
      },
      () => {
        if (active) {
          setLoading(undefined);
          setError("No se pudo abrir la plantilla. Vuelve a intentarlo.");
        }
      },
    );
    return () => {
      active = false;
    };
  }, [loading, open]);
  return (
    <div className="gallery">
      <h1>Galería</h1>
      <div className="segments" role="group" aria-label="Colecciones">
        {["Para practicar", "Mis dibujos"].map((name, i) => (
          <button
            key={name}
            aria-pressed={saved === !!i}
            onClick={() => {
              setLoading(undefined);
              setError("");
              switchTab(!!i);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {saved ? (
        <Saved open={open} home={home} />
      ) : (
        <>
          <p>Elige una plantilla y practica gratis a tu ritmo.</p>
          {error && <p role="alert">{error}</p>}
          <section className="grid practice">
            {categories.map((c) => (
              <article
                className={"card " + c.id}
                key={c.id}
                aria-label={c.name}
              >
                <button
                  className="practice-open"
                  onClick={() => setLoading(c)}
                  aria-label={"Abrir " + c.name}
                >
                  <div className="art">
                    <img className="sketch" src={art(c, "sketch")} alt="" />
                    <img className="reference" src={art(c)} alt="" />
                  </div>
                  <span>{c.name}</span>
                </button>
                <div className="practice-actions">
                  <button onClick={() => setLoading(c)}>
                    <Layers />
                    {loading === c ? "Abriendo…" : "Paso a paso"}
                  </button>
                  <button
                    onClick={() => {
                      setLoading(undefined);
                      trace(art(c, "sketch"));
                    }}
                  >
                    <Copy />
                    Calcar
                  </button>
                </div>
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
