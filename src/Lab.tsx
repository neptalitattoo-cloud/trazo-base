import { useState } from "react";
import { categories, art } from "./catalog";
import { Modal, Slider } from "./components";
import {
  models,
  generate,
  request,
  storeKeys,
  readProxy,
  usesProxy,
  sendsPhoto,
  type Outcome,
  type Provider,
} from "./providers";
import { Photo, activePhoto, type Selection } from "./Photo";
import { estimate } from "./billing";
type Result = {
  p: Provider;
  ms: number;
  frames: string[];
  error?: string;
  source?: string;
};
export const storageKey = "trazo-base.claves";
export function Lab({
  providers,
  update,
  close,
  authorize,
}: {
  providers: Provider[];
  update: (p: Provider[]) => void;
  close: () => void;
  authorize: (proceed: () => void) => void;
}) {
  const [remember, keep] = useState(!!localStorage.getItem(storageKey)),
    [selected, select] = useState([0, 3]),
    [cat, choose] = useState(categories[0]),
    [selection, set] = useState<Selection>({ source: art(cat) }),
    [busy, wait] = useState(false),
    [results, show] = useState<Result[]>([]),
    [step, move] = useState(1),
    [rate, exchange] = useState(0.92),
    [coin, price] = useState(0.28),
    [custom, edit] = useState(
      !models.includes(
        providers.find((p) => p.name === "Google Gemini")?.model ?? "",
      ),
    ),
    [error, msg] = useState(""),
    [proxy] = useState(readProxy);
  function persist(ps: Provider[], save = remember) {
    update(ps);
    keep(save);
    if (save) localStorage.setItem(storageKey, storeKeys(ps));
    else localStorage.removeItem(storageKey);
  }
  function patch(i: number, values: Partial<Provider>) {
    persist(providers.map((p, j) => (i === j ? { ...p, ...values } : p)));
  }
  async function run() {
    wait(true);
    show([]);
    move(1);
    msg("");
    try {
      const input = request(
        await activePhoto(selection),
        cat,
        !!selection.framed,
      );
      show(
        await Promise.all(
          providers
            .filter((_, i) => selected.includes(i))
            .map(async (p) => {
              const t = performance.now();
              let error = "";
              const outcome: Outcome = {};
              const frames = await generate(
                p,
                input,
                false,
                proxy,
                outcome,
              ).catch((e: unknown) => {
                error = e instanceof Error ? e.message : String(e);
                return [];
              });
              return {
                p: { ...p, key: p.key ? "real" : "" },
                frames,
                error,
                source: outcome.source,
                ms: Math.round(performance.now() - t),
              };
            }),
        ),
      );
    } catch {
      msg("No se pudo preparar la foto.");
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title="Comparar modelos (Lab API)" close={close} wide>
      {proxy.url && (
        <p>Servidor de IA activo: {proxy.url}. Se usa cuando no hay clave.</p>
      )}
      <p>
        Las opciones con servidor o clave envían la foto y pueden generar cargos
        reales de API. Las demos funcionan en este dispositivo. El laboratorio
        no gasta monedas.
      </p>
      <fieldset disabled={busy}>
        <div className="labgrid">
          <div>
            <select
              aria-label="Categoría"
              value={cat.id}
              onChange={(e) => {
                const c = categories.find((c) => c.id === e.target.value)!;
                choose(c);
                set({ source: art(c) });
              }}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <Photo key={cat.id} cat={cat} selection={selection} set={set}>
              <button
                className="primary"
                disabled={
                  selected.length < 2 ||
                  coin <= 0 ||
                  rate <= 0 ||
                  selected.some((i) => !providers[i].model)
                }
                onClick={() => {
                  if (selected.some((i) => sendsPhoto(providers[i], proxy)))
                    authorize(run);
                  else void run();
                }}
              >
                {busy ? "Generando…" : "Comparar modelos"}
              </button>
            </Photo>
          </div>
          <div>
            {providers.map((p, i) => (
              <div className="provider" key={p.name}>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.includes(i)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, i]
                          : selected.filter((j) => j !== i),
                      )
                    }
                  />
                  {p.name}{" "}
                  {i < 3 &&
                    (p.key
                      ? "· API real"
                      : usesProxy(p, proxy)
                        ? "· Servidor"
                        : "· Demo")}
                </label>
                {p.name === "Google Gemini" && (
                  <>
                    <select
                      aria-label="Modelo Gemini"
                      value={custom ? "" : p.model}
                      onChange={(e) => {
                        edit(!e.target.value);
                        patch(i, { model: e.target.value });
                      }}
                    >
                      {models.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                      <option value="">Modelo personalizado</option>
                    </select>
                    {custom && (
                      <input
                        placeholder="ID de modelo"
                        value={p.model}
                        onChange={(e) =>
                          patch(i, { model: e.target.value.trim() })
                        }
                      />
                    )}
                  </>
                )}
                {i < 3 && (
                  <div className="row">
                    <input
                      aria-label={"Clave de " + p.name}
                      autoComplete="off"
                      type="password"
                      placeholder="Clave API"
                      value={p.key}
                      onChange={(e) => patch(i, { key: e.target.value.trim() })}
                    />
                    <label>
                      USD{" "}
                      <input
                        aria-label={"Coste de " + p.name}
                        type="number"
                        min="0"
                        step=".01"
                        value={p.usd}
                        onChange={(e) =>
                          patch(i, { usd: Math.max(0, +e.target.value) })
                        }
                      />
                    </label>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <p>
          En github.io, otras webs del mismo origen pueden leer las claves
          guardadas en este navegador. Por defecto solo se conservan en memoria
          hasta recargar.
        </p>
        <div className="row">
          <label>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => persist(providers, e.target.checked)}
            />
            Recordar
          </label>
          <button
            onClick={() =>
              persist(
                providers.map((p) => ({ ...p, key: "" })),
                false,
              )
            }
          >
            Borrar claves
          </button>
        </div>
        <div className="row">
          <label>
            EUR por USD{" "}
            <input
              type="number"
              min=".01"
              step=".01"
              value={rate}
              onChange={(e) => exchange(+e.target.value)}
            />
          </label>
          <label>
            EUR por moneda{" "}
            <input
              type="number"
              min=".01"
              step=".01"
              value={coin}
              onChange={(e) => price(+e.target.value)}
            />
          </label>
        </div>

        {error}
      </fieldset>
      {results.length > 0 && (
        <>
          <Slider step={step} set={move} />
          <div className="results">
            {results.map(({ p, frames, error, source }) => (
              <div key={p.name}>
                <strong>
                  {p.name}
                  {source?.startsWith("IA ·") ? " · " + source : ""}
                </strong>
                {frames.length ? (
                  <img alt={p.name + " paso " + step} src={frames[step - 1]} />
                ) : (
                  <p role="alert">
                    {error || "Error de API."} Revisa modelo, clave y conexión.
                  </p>
                )}
              </div>
            ))}
          </div>
          <h3>Coste y margen estimados</h3>
          <p>
            Por lámina de 9 pasos, con comisión de tienda del 15 %. En demo se
            proyecta el coste de la API.
          </p>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    "Proveedor",
                    "Modelo",
                    "Latencia (ms)",
                    "USD",
                    "EUR",
                    "Monedas sugeridas",
                    "Margen neto (€)",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map(({ p, ms, source }) => {
                  const usd = providers.find((a) => a.name === p.name)!.usd;
                  const { eur, suggested, margin } = estimate(usd, rate, coin);
                  return (
                    <tr key={p.name}>
                      <td>
                        {p.name}
                        {!p.key && p.name !== "Local"
                          ? source?.startsWith("IA ·")
                            ? " (servidor)"
                            : " (demo)"
                          : ""}
                      </td>
                      <td>{p.model}</td>
                      <td>{ms}</td>
                      <td>{usd}</td>
                      <td>{eur.toFixed(3)}</td>
                      <td>{suggested}</td>
                      <td>{margin.toFixed(3)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}
