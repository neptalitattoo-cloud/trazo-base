import type { OpenTrace } from "./tracing";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Images,
  Layers,
  Sparkle,
  Trash2,
} from "lucide-react";
import { art, categories, categoryFor, type Category } from "./catalog";
import { previewAt, usePracticeSheets } from "./practice";
import { Templates, type Favorites } from "./Templates";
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
  frames,
  index,
  active,
}: {
  cat: Category;
  frames: string[] | null | undefined;
  index: number;
  active: boolean;
}) {
  const [step, setStep] = useState(9);

  useEffect(() => {
    if (!active || !frames) return;
    let timer: number;
    function tick() {
      // Reparte los ejemplos por la secuencia para mostrar varias fases a la vez.
      const { step, delay } = previewAt(
        performance.now() + 7200 + index * 1590,
      );
      setStep(step);
      timer = window.setTimeout(tick, delay + 1);
    }
    tick();
    return () => clearTimeout(timer);
  }, [frames, index, active]);

  const current = active ? step : 9;
  return (
    <div className="art">
      {frames && <img className="sketch" src={frames[current - 1]} alt="" />}
      <img
        className={frames === null ? "template-photo" : "reference"}
        src={art(cat)}
        alt={"Referencia de " + cat.name}
      />
      {frames && <span className="step-badge">Paso {current}</span>}
    </div>
  );
}

function Shelf({
  title,
  showAll,
  children,
}: {
  title: string;
  showAll: () => void;
  children: ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  function slide(direction: number) {
    const row = strip.current!;
    row.scrollBy({ left: direction * row.clientWidth * 0.8 });
  }
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-heading">
        <h2>{title}</h2>
        <button
          className="slide"
          aria-label="Deslizar a la izquierda"
          onClick={() => slide(-1)}
        >
          <ChevronLeft />
        </button>
        <button
          className="slide"
          aria-label="Deslizar a la derecha"
          onClick={() => slide(1)}
        >
          <ChevronRight />
        </button>
        <button className="see-all" onClick={showAll}>
          Ver todo <ChevronRight />
        </button>
      </div>
      <div className="strip" ref={strip}>
        {children}
      </div>
    </section>
  );
}

// En la segunda tira destacamos ejemplos distintos a los primeros tutoriales.
const featured = ["animal", "anime", "car", "fruit"];
const templates = [
  ...featured.map(categoryFor),
  ...categories.filter((c) => !featured.includes(c.id)),
];

export function Home({
  select,
  trace,
  active,
  favorites,
  showAll,
  setShowAll,
}: {
  select: (cat: Category) => void;
  trace: OpenTrace;
  active: boolean;
  favorites: Favorites;
  showAll: boolean;
  setShowAll: (show: boolean) => void;
}) {
  const animated = usePreviewMotion();
  const { frames } = usePracticeSheets();
  const cards = (playing: boolean) =>
    categories.map((c, i) => (
      <button
        className={"card tutorial " + c.id}
        aria-label={c.name}
        onClick={() => select(c)}
        key={c.id}
      >
        <Preview
          cat={c}
          frames={frames[c.id]}
          index={i}
          active={playing && animated}
        />
        <div className="caption">
          <div>
            {c.name}
            <small>9 pasos</small>
          </div>
          <ChevronRight />
        </div>
      </button>
    ));
  return (
    <div className="home">
      <Shelf title="Tutoriales paso a paso" showAll={() => setShowAll(true)}>
        {cards(active)}
      </Shelf>
      <button
        className="trace-invite"
        onClick={() => trace(null)}
        aria-label="Modo calco"
      >
        <span>
          <strong>Modo calco</strong>
          <small>Calca una foto o una plantilla en papel o en pantalla.</small>
          <span className="trace-link">
            Abrir estudio <ArrowRight />
          </span>
        </span>
        <span className="trace-art" aria-hidden="true">
          <Sparkle />
          <img className="trace-ref" src={art(categoryFor("animal"))} alt="" />
          {frames.animal && (
            <img className="trace-paper" src={frames.animal[8]} alt="" />
          )}
          <span className="pencil" />
        </span>
      </button>
      <Shelf title="Plantillas para calcar" showAll={() => trace(null)}>
        <Templates items={templates} favorites={favorites} choose={trace} />
      </Shelf>
      {showAll && (
        <Modal
          title="Tutoriales paso a paso"
          close={() => setShowAll(false)}
          wide
        >
          <div className="tutorial-grid">{cards(true)}</div>
        </Modal>
      )}
    </div>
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
                {d.style && <small>{d.style}</small>}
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
  trace: OpenTrace;
  saved: boolean;
  switchTab: (saved: boolean) => void;
}) {
  const { frames, retry } = usePracticeSheets();
  return (
    <div className="gallery">
      <h1>Galería</h1>
      <div className="segments" role="group" aria-label="Colecciones">
        {["Para practicar", "Mis dibujos"].map((name, i) => (
          <button
            key={name}
            aria-pressed={saved === !!i}
            onClick={() => switchTab(!!i)}
          >
            {name}
          </button>
        ))}
      </div>
      <button className="studio-link" onClick={() => trace(null)}>
        <Copy /> Estudio de calco <ArrowRight />
      </button>
      {saved ? (
        <Saved open={open} home={home} />
      ) : (
        <>
          <p>Elige una plantilla y practica gratis a tu ritmo.</p>
          <section className="grid practice">
            {categories.map((c) => {
              const steps = frames[c.id];
              const photo = art(c);
              const showSteps = () => {
                if (steps)
                  open({
                    id: 0,
                    cat: c.id,
                    frames: steps,
                    photo,
                    source: "Plantilla",
                  });
              };
              return (
                <article
                  className={"card " + c.id}
                  key={c.id}
                  aria-label={c.name}
                >
                  <button
                    className="practice-open"
                    disabled={!steps}
                    onClick={showSteps}
                    aria-label={"Abrir " + c.name}
                  >
                    <div className="art">
                      {steps && (
                        <img className="sketch" src={steps[8]} alt="" />
                      )}
                      <img className="reference" src={photo} alt="" />
                    </div>
                    <span>{c.name}</span>
                  </button>
                  <div className="practice-actions">
                    {steps === null ? (
                      <button onClick={retry}>Reintentar carga</button>
                    ) : (
                      <>
                        <button disabled={!steps} onClick={showSteps}>
                          <Layers />
                          Paso a paso
                        </button>
                        <button
                          disabled={!steps}
                          onClick={() =>
                            steps &&
                            trace({
                              frames: steps,
                              step: 9,
                              id: "plantilla-" + c.id,
                              template: true,
                            })
                          }
                        >
                          <Copy />
                          Calcar
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
