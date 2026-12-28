import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Settings,
  Coins,
  FolderOpen,
  Pencil,
  ChevronDown,
  FlaskConical,
  Check,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "./style.css";
import { categories, categoryFor, art, type Category } from "./catalog";
import {
  restoreKeys,
  request,
  generate,
  readProxy,
  saveProxy,
  cleanProxyUrl,
  usesProxy,
  type Outcome,
  type Proxy,
} from "./providers";
import { charge, packs, simulated } from "./billing";
import { all, save, type Drawing } from "./storage";
import { Viewer, Modal } from "./components";
import { Lab, storageKey } from "./Lab";
import { Photo, activePhoto, type Selection } from "./Photo";
import { centered } from "./crop";
function Card({ cat, open }: { cat: Category; open: () => void }) {
  return (
    <button className={"card " + cat.id} aria-label={cat.name} onClick={open}>
      <div className="art">
        <svg viewBox="0 0 340 190" aria-hidden="true">
          <circle cx="170" cy="94" r="77" />
          <circle
            cx="170"
            cy="94"
            r="76"
            strokeDasharray="2 6"
            transform="translate(-2 2)"
          />
          <path
            d="M37 106L305 82M158 6L182 186M74 164L261 22"
            strokeDasharray="5 5"
          />
          <path d="M63 40h12m-6 -6v12M264 147h12m-6 -6v12M243 39h9m-4 -5v10M77 139h8m-4 -4v8" />
        </svg>
        <img src={art(cat, "sketch")} alt="" />
      </div>
      <div className="caption">
        <div>
          {cat.name}
          <small>{cat.detail}</small>
        </div>
        <span>
          <ArrowRight />
        </span>
      </div>
    </button>
  );
}
function ProxySettings({
  proxy,
  update,
}: {
  proxy: Proxy;
  update: (p: Proxy) => void;
}) {
  const [url, setUrl] = useState(proxy.url),
    [access, setAccess] = useState(proxy.access),
    [note, setNote] = useState("");
  return (
    <fieldset className="proxy">
      <h3>Servidor de IA</h3>
      <p>
        El servidor usa Nano Banana 3 de fal.ai. Ante fallos o límites de
        solicitudes, recurre automáticamente a OpenAI si está configurado.
        La clave que indiques en el laboratorio tiene prioridad.
      </p>
      <label>
        URL del servidor
        <input
          aria-label="URL del servidor de IA"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://trazo-base-proxy.example.workers.dev"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <label>
        Código de acceso beta (opcional)
        <input
          aria-label="Código de acceso beta"
          type="password"
          autoComplete="off"
          value={access}
          onChange={(e) => setAccess(e.target.value)}
        />
      </label>
      <div className="row">
        <button
          onClick={() => {
            const clean = cleanProxyUrl(url);
            if (url.trim() && !clean) {
              setNote("La URL debe empezar por https:// (o http://localhost).");
              return;
            }
            const next = { url: clean, access: access.trim() };
            saveProxy(next);
            update(readProxy());
            setUrl(readProxy().url);
            setNote(
              clean
                ? "Servidor guardado."
                : "Se usará el servidor predeterminado.",
            );
          }}
        >
          Guardar servidor
        </button>
        <button
          onClick={() => {
            saveProxy({ url: "", access: "" });
            setUrl(readProxy().url);
            setAccess("");
            update(readProxy());
            setNote("Servidor predeterminado restaurado.");
          }}
        >
          Restablecer
        </button>
      </div>
      <p role="status">
        {note ||
          (proxy.url
            ? "Servidor activo: " + proxy.url
            : "Sin servidor configurado.")}
      </p>
    </fieldset>
  );
}
const screens = ["home", "photo", "viewer"] as const;
type Screen = (typeof screens)[number];

function Progress({
  screen,
  go,
  busy,
}: {
  screen: Screen;
  go: (s: Screen) => void;
  busy: boolean;
}) {
  const current = screens.indexOf(screen);
  return (
    <ol className="progress" aria-label="Cómo dibujar">
      {["Tema", "Tu foto", "Dibujo"].map((label, i) => {
        const done = i < current;
        const content = (
          <>
            <span>{done ? <Check /> : i + 1}</span>
            {label}
          </>
        );
        return (
          <li key={label} aria-current={i === current ? "step" : undefined}>
            {done ? (
              <button
                disabled={busy}
                onClick={() => go(screens[i])}
                aria-label={i === 0 ? "Cambiar tema" : "Cambiar foto"}
              >
                {content}
              </button>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ol>
  );
}

function useUpdates(atHome: boolean) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    let controlled = !!sw.controller;
    function changed() {
      if (controlled) setAvailable(true);
      controlled = true;
    }
    function check() {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void sw.ready
          .then((registration) => registration.update())
          .catch(() => {});
      }
    }
    sw.addEventListener("controllerchange", changed);
    document.addEventListener("visibilitychange", check);
    return () => {
      sw.removeEventListener("controllerchange", changed);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  // No interrumpir una foto, un dibujo ni un diálogo abierto.
  useEffect(() => {
    if (available && atHome) window.location.reload();
  }, [available, atHome]);
}

function App() {
  const [screen, page] = useState<Screen>("home"),
    [modal, open] = useState(""),
    [cat, choose] = useState(categories[0]),
    [selection, set] = useState<Selection>({ source: art(cat) }),
    [drawings, list] = useState<Drawing[]>([]),
    [drawing, view] = useState<Drawing>(),
    [coins, balance] = useState(
      Number(localStorage.getItem("trazo.saldo")) || 0,
    ),
    [local, setLocal] = useState(
      () => localStorage.getItem("trazo.local") === "1",
    ),
    [online, setOnline] = useState(navigator.onLine),
    [provider, index] = useState(0),
    [fail, simulate] = useState(false),
    [busy, wait] = useState(false),
    [error, msg] = useState(""),
    [providers, update] = useState(() => {
      let keys: string[] = [];
      try {
        keys = JSON.parse(localStorage.getItem(storageKey) || "[]");
      } catch {
        /* Se omiten datos dañados. */
      }
      return restoreKeys(keys);
    }),
    [proxy, setProxy] = useState<Proxy>(readProxy);
  useUpdates(screen === "home" && !modal);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  const localOnly = local || !online;
  const selected = providers[provider];
  function change(delta: number) {
    const value = Number(localStorage.getItem("trazo.saldo") || 0) + delta;
    localStorage.setItem("trazo.saldo", String(value));
    balance(value);
  }
  function go(s: Screen) {
    page(s);
    open("");
    msg("");
    window.scrollTo(0, 0);
  }
  function select(c: Category) {
    choose(c);
    set({ source: art(c) });
    go("photo");
  }
  async function create(useLocal: boolean) {
    const p = useLocal ? providers[3] : selected;
    if (!useLocal && !coins) {
      open("shop");
      return;
    }
    wait(true);
    msg("");
    async function process() {
      const photo = await activePhoto(selection),
        outcome: Outcome = {},
        frames = await generate(
          p,
          request(photo, cat, !!selection.framed),
          fail,
          proxy,
          outcome,
        );
      const d = {
        id: Date.now(),
        photo,
        frames,
        cat: cat.id,
        source: outcome.source ?? p.name,
      };
      await save(d);
      view(d);
      go("viewer");
    }
    try {
      if (!useLocal) await charge(coins, change, process);
      else await process();
    } catch (e) {
      const denied = e instanceof Error && /^Error (401|403)\b/.test(e.message);
      msg(
        useLocal
          ? "No se pudo guardar el dibujo. Comprueba el espacio disponible."
          : (denied
              ? "Revisa tu acceso en Ajustes."
              : "No se pudo crear el dibujo. Vuelve a intentarlo.") +
              " Se devolvió 1 moneda.",
      );
    } finally {
      wait(false);
    }
  }
  const close = () => open("");
  return (
    <>
      <header>
        <nav>
          <button disabled={busy} className="brand" onClick={() => go("home")}>
            <svg
              viewBox="0 0 44 44"
              fill="none"
              stroke="currentColor"
              strokeWidth="4.3"
              strokeLinecap="round"
            >
              <path d="M5 22Q20 3 24 6C28 9 2 32 7 34S35 5 38 11S15 38 21 38Q24 39 39 25" />
            </svg>
            Trazo Base
          </button>
          <button
            disabled={busy}
            className="folder"
            aria-label="Mis dibujos"
            onClick={async () => {
              list(await all());
              open("gallery");
            }}
          >
            <FolderOpen />
            <span>Mis dibujos</span>
          </button>
          <button
            disabled={busy}
            className="coins"
            onClick={() => open("shop")}
          >
            <Coins />
            {coins} {coins === 1 ? "moneda" : "monedas"}
          </button>
          <button
            disabled={busy}
            aria-label="Ajustes"
            onClick={() => open("settings")}
          >
            <Settings />
          </button>
        </nav>
      </header>
      <main>
        <Progress screen={screen} busy={busy} go={go} />
        {screen === "home" ? (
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
                    <path
                      d="M4 11Q94 -3 205 8Q104 5 28 13"
                      fill="currentColor"
                    />
                  </svg>
                </span>
              </h1>
            </div>
            <section className="grid">
              {categories.map((c) => (
                <Card cat={c} key={c.id} open={() => select(c)} />
              ))}
            </section>
          </>
        ) : screen === "photo" ? (
          <fieldset disabled={busy} className="photo-page">
            <Photo
              cat={cat}
              selection={selection}
              set={(s) => {
                set(s);
                msg("");
              }}
              showTitle
            >
              <button
                disabled={!localOnly && !selected.model}
                className="primary"
                onClick={() => create(localOnly)}
              >
                {busy ? "Preparando tu dibujo…" : "Crear mi dibujo paso a paso"}
                {!busy && <ArrowRight />}
              </button>
              <p className="price">
                {localOnly ? (
                  "Gratis · Tu foto se queda en este dispositivo"
                ) : (
                  <>
                    <Coins />1 moneda ·{" "}
                    {selected.key
                      ? "Se enviará tu foto. Puede haber cargos."
                      : usesProxy(selected, proxy)
                        ? "Se enviará tu foto para crear el dibujo"
                        : "Prueba en este dispositivo"}
                  </>
                )}
              </p>
              {!localOnly && (
                <button className="secondary" onClick={() => create(true)}>
                  <Pencil />
                  Dibujar gratis sin conexión
                </button>
              )}
              {error && <p role="alert">{error}</p>}
            </Photo>
          </fieldset>
        ) : (
          drawing && <Viewer key={drawing.id} drawing={drawing} />
        )}
      </main>
      {modal === "shop" && (
        <Modal title="Tienda de monedas" close={close}>
          {screen === "photo" && !coins && (
            <p>Necesitas una moneda para crear tu dibujo.</p>
          )}
          <p>
            <strong>Modo pruebas</strong> · Sin cobros reales
          </p>
          {packs.map((pack) => (
            <button
              className="option"
              key={pack[0]}
              onClick={async () => {
                change(await simulated.purchase(pack));
                close();
              }}
            >
              <Coins />
              {pack[0]} monedas
              <span>{pack[1].toFixed(2).replace(".", ",")} €</span>
            </button>
          ))}
        </Modal>
      )}
      {modal === "settings" && (
        <Modal title="Ajustes" close={close}>
          <label className="local-choice">
            <input
              type="checkbox"
              checked={local}
              onChange={(e) => {
                setLocal(e.target.checked);
                localStorage.setItem(
                  "trazo.local",
                  e.target.checked ? "1" : "0",
                );
              }}
            />
            <span>
              Modo local<small>Practica gratis sin enviar tu foto.</small>
            </span>
          </label>
          <details className="advanced">
            <summary>
              Opciones avanzadas <ChevronDown />
            </summary>
            <ProxySettings proxy={proxy} update={setProxy} />
            <label htmlFor="provider">Proveedor</label>
            <select
              id="provider"
              value={provider}
              onChange={(e) => index(+e.target.value)}
            >
              {providers.slice(0, 3).map((a, i) => (
                <option value={i} key={a.name}>
                  {a.name === "fal.ai"
                    ? "fal.ai · Nano Banana 3 (principal)"
                    : a.name === "OpenAI Images"
                      ? "OpenAI (respaldo opcional)"
                      : a.name}
                </option>
              ))}
            </select>
            <button className="option" onClick={() => open("lab")}>
              <FlaskConical />
              Comparar modelos (Lab API)
            </button>
            <label>
              <input
                type="checkbox"
                checked={fail}
                onChange={(e) => simulate(e.target.checked)}
              />
              Simular fallo de IA en demo
            </label>
          </details>
        </Modal>
      )}
      {modal === "lab" && (
        <Lab providers={providers} update={update} close={close} />
      )}
      {modal === "gallery" && (
        <Modal title="Mis dibujos" close={close}>
          {!drawings.length && (
            <p>Aquí se guardarán los dibujos de este dispositivo.</p>
          )}
          {drawings.map((d) => (
            <button
              className="option"
              key={d.id}
              onClick={() => {
                choose(categoryFor(d.cat));
                set({
                  source: d.photo,
                  framed: { photo: d.photo, crop: centered },
                });
                view(d);
                go("viewer");
              }}
            >
              <img width="66" src={d.frames[8]} alt="" />
              <div>
                {categoryFor(d.cat).name}
                <small>{new Date(d.id).toLocaleString("es")}</small>
              </div>
            </button>
          ))}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js", {
    updateViaCache: "none",
  });
