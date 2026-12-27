import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  Settings,
  Coins,
  FolderOpen,
  PenTool,
  Sparkles,
  FlaskConical,
  Check,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "./style.css";
import { categories, art, type Category } from "./catalog";
import {
  restoreKeys,
  request,
  generate,
  readProxy,
  saveProxy,
  cleanProxyUrl,
  usesProxy,
  proxyProvider,
  proxyLabel,
  type Outcome,
  type Proxy,
} from "./providers";
import { charge, packs, simulated } from "./billing";
import { all, save, type Drawing } from "./storage";
import { Photo, Viewer, Modal } from "./components";
import { Lab, storageKey } from "./Lab";
import { normalize } from "./engine";
function Card({ cat, open }: { cat: Category; open: () => void }) {
  return (
    <button className={"card " + cat.id} onClick={open}>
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
      <h3>Servidor de IA (proxy)</h3>
      <p>
        Con la URL del servidor, «IA paso a paso» genera con Nano Banana 3 sin
        escribir claves en este dispositivo. Una clave escrita en el laboratorio
        tiene prioridad.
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
            setUrl(clean);
            setNote(clean ? "Servidor guardado." : "Sin servidor: se usa la demo local.");
          }}
        >
          Guardar servidor
        </button>
        <button
          onClick={() => {
            saveProxy({ url: "", access: "" });
            setUrl("");
            setAccess("");
            update(readProxy());
            setNote("Servidor borrado.");
          }}
        >
          Borrar servidor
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
function App() {
  const [screen, page] = useState("home"),
    [modal, open] = useState(""),
    [cat, choose] = useState(categories[0]),
    [src, set] = useState(""),
    [drawings, list] = useState<Drawing[]>([]),
    [drawing, view] = useState<Drawing>(),
    [coins, balance] = useState(
      Number(localStorage.getItem("trazo.saldo")) || 0,
    ),
    [ai, mode] = useState(false),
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
  const p = providers[ai ? provider : 3];
  const proxied = ai && usesProxy(p, proxy);
  function change(delta: number) {
    const value = Number(localStorage.getItem("trazo.saldo") || 0) + delta;
    localStorage.setItem("trazo.saldo", String(value));
    balance(value);
  }
  function go(s: string) {
    page(s);
    open("");
    msg("");
    window.scrollTo(0, 0);
  }
  function select(c: Category) {
    choose(c);
    set(art(c));
    mode(false);
    go("photo");
  }
  async function create() {
    if (ai && !coins) {
      open("shop");
      return;
    }
    wait(true);
    msg("");
    async function process() {
      const photo = await normalize(src),
        outcome: Outcome = {},
        frames = await generate(p, request(photo, cat), fail, proxy, outcome);
      const d = {
        id: Date.now(),
        photo,
        frames,
        cat: cat.id,
        source: !ai
          ? "Vista local"
          : outcome.via === "fal" || outcome.via === "openai"
            ? proxyLabel(outcome.via)
            : p.name + (p.key ? "" : " · Demo"),
      };
      await save(d);
      view(d);
      go("viewer");
    }
    try {
      if (ai) await charge(coins, change, process);
      else await process();
    } catch (e) {
      const why =
        proxied && e instanceof Error && /^Error \d|^No se pudo conectar|^El servidor/.test(e.message)
          ? " " + e.message
          : "";
      msg(
        ai
          ? "No se pudo completar el dibujo. Se devolvió 1 moneda." + why
          : "No se pudo generar o guardar el dibujo. Comprueba el espacio disponible.",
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
              <p>Dibujo paso a paso con formas y esquema</p>
            </div>
            <section className="grid">
              {categories.map((c) => (
                <Card cat={c} key={c.id} open={() => select(c)} />
              ))}
            </section>
          </>
        ) : (
          <>
            <button
              className="back"
              disabled={busy}
              onClick={() => go(screen === "viewer" ? "photo" : "home")}
            >
              <ArrowLeft />
              {screen === "viewer" ? "Cambiar foto" : "Categorías"}
            </button>
            {screen === "photo" ? (
              <>
                <h1>Elige foto o ejemplo</h1>
                <p>{cat.name}</p>
                <fieldset disabled={busy} className="setup">
                  <Photo cat={cat} src={src} set={set} />
                  <div>
                    {[false, true].map((a) => (
                      <button
                        key={String(a)}
                        className="option"
                        aria-pressed={a === ai}
                        onClick={() => {
                          mode(a);
                          msg("");
                        }}
                      >
                        {a ? <Sparkles /> : <PenTool />}
                        <div>
                          {a ? "IA paso a paso" : "Vista local"}
                          <small>
                            {a ? "1 moneda" : "Gratis, sin conexión"}
                          </small>
                        </div>
                        {a === ai && <Check />}
                      </button>
                    ))}
                    {ai && (
                      <>
                        <select
                          aria-label="Proveedor"
                          value={provider}
                          onChange={(e) => index(+e.target.value)}
                        >
                          {providers.slice(0, 3).map((a, i) => (
                            <option value={i} key={i}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                        <p>
                          {p.key
                            ? "API real · Se enviará tu foto y pueden aplicarse cargos."
                            : proxied
                              ? "Servidor de IA · " +
                                proxyLabel(proxyProvider(p.name)) +
                                " · Se enviará tu foto al servidor."
                              : "Demo sin clave · Simulación local"}
                        </p>
                      </>
                    )}
                    <button
                      disabled={!p.model}
                      className="primary"
                      onClick={create}
                    >
                      {busy ? "Generando…" : "Generar paso a paso"}
                      <ArrowRight />
                    </button>
                    {error && <p role="alert">{error}</p>}
                  </div>
                </fieldset>
              </>
            ) : (
              drawing && <Viewer drawing={drawing} />
            )}
          </>
        )}
      </main>
      {modal === "shop" && (
        <Modal title="Tienda de monedas" close={close}>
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
          <ProxySettings proxy={proxy} update={setProxy} />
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
                choose(categories.find((c) => c.id === d.cat)!);
                set(d.photo);
                view(d);
                mode(false);
                go("viewer");
              }}
            >
              <img width="66" src={d.frames[8]} alt="" />
              <div>
                {categories.find((c) => c.id === d.cat)?.name}
                <small>
                  {d.source} · {new Date(d.id).toLocaleString("es")}
                </small>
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
  navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js");
