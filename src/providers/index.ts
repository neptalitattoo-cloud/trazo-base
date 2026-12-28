import { decode, local, splitSheet } from "../engine";
import { stepsFor, type Category } from "../catalog";
import { practiceFrames } from "../practice";
export const models = [
  "gemini-nano-banana-3",
  "gemini-3.1-flash-image",
  "gemini-3-pro-image",
];
// Orden anterior a la comparativa real; solo sirve para leer claves guardadas por índice.
const legacyOrder = ["Google Gemini", "OpenAI Images", "fal.ai", "Local"];
export const defaults = [
  { name: "fal.ai", model: "google/nano-banana-3/edit", usd: 0.065 },
  { name: "OpenAI Images", model: "gpt-image-2.6-flare", usd: 0.12 },
  { name: "Google Gemini", model: models[0], usd: 0.065 },
  { name: "Local", model: "Lápiz", usd: 0 },
].map((p) => ({ ...p, key: "" }));
export type Provider = (typeof defaults)[number];
// Las claves recordadas se guardan por nombre de proveedor para que un cambio
// de orden no las asigne a otro proveedor. Los arrays antiguos se leen por el orden anterior.
export function restoreKeys(saved: unknown): Provider[] {
  const byName: Record<string, unknown> = {};
  if (Array.isArray(saved))
    legacyOrder.forEach((n, i) => (byName[n] = saved[i]));
  else if (saved && typeof saved === "object") Object.assign(byName, saved);
  return defaults.map((p) => ({
    ...p,
    key: typeof byName[p.name] === "string" ? (byName[p.name] as string) : "",
  }));
}
export const storeKeys = (ps: Provider[]) =>
  JSON.stringify(Object.fromEntries(ps.map((p) => [p.name, p.key])));
export const drawingStyles = [
  {
    name: "Lápiz limpio",
    hint: "Líneas claras y sombras suaves",
    prompt:
      "Grafito HB y 2B limpio, líneas claras de grosor variable, rayado visible y sombreado suave que sigue la forma.",
  },
  {
    name: "Carbón marcado",
    hint: "Sombras intensas y mucho contraste",
    prompt:
      "Carboncillo expresivo, trazos anchos y textura de carbón en las marcas, sombras intensas, negros profundos y alto contraste.",
  },
  {
    name: "Tinta anime",
    hint: "Contornos nítidos y tramas de manga",
    prompt:
      "Entintado limpio de anime y manga, contornos negros de grosor variable, tramas de puntos definidas y sombras planas.",
  },
  {
    name: "Línea arquitectónica",
    hint: "Trazos precisos y perspectiva",
    prompt:
      "Estilógrafo técnico preciso, líneas limpias y finas, perspectiva marcada, aristas nítidas y sombreado en rayas paralelas.",
  },
  {
    name: "Boceto suave",
    hint: "Trazos ligeros y sueltos",
    prompt:
      "Trazo suelto, ligero y gestual, líneas de búsqueda superpuestas, composición aireada con contornos abiertos y muy pocas sombras.",
  },
  {
    name: "Acuarela",
    hint: "Capas de agua y un solo tono",
    prompt:
      "Lápiz ligero con aguadas suaves monocromáticas, capas transparentes y bordes delicados. Construye las sombras con agua y pigmento, sin rayado.",
  },
] as const;
export type DrawingStyle = (typeof drawingStyles)[number];

const subjects: Record<string, string> = {
  portrait:
    "Conserva las distancias entre los rasgos y la expresión del rostro.",
  hand: "Construye el volumen anatómico respetando las articulaciones y proporciones visibles.",
  animal: "Mantén la especie, la postura y las marcas del animal.",
  landscape:
    "Respeta el horizonte y separa los planos de profundidad del paisaje.",
  botanical:
    "Sigue el crecimiento de tallos, hojas y pétalos, respetando sus solapamientos.",
  skull:
    "Construye los volúmenes del objeto a partir de sus ejes y caras visibles.",
  anime:
    "Estiliza al personaje como anime, con ojos expresivos, mandíbula sencilla y mechones agrupados, sin cambiar su identidad.",
  couple:
    "Incluye a las dos personas desde el primer paso. Respeta las dos identidades, la distancia y la inclinación relativa de sus cabezas.",
  car: "Conserva la perspectiva del vehículo, la distancia entre ruedas y las elipses de los neumáticos.",
  fruit:
    "Respeta el número y la posición de las frutas y verduras, sus volúmenes, tallos y sombras de contacto.",
};

export function request(
  photo: string,
  category: Category,
  custom = false,
  style: DrawingStyle = drawingStyles[0],
) {
  return {
    photo,
    category,
    custom,
    prompt: `Convierte la foto en una lámina cuadrada con nueve dibujos en una cuadrícula invisible de 3 × 3, sobre UN SOLO fondo blanco puro continuo (#FFFFFF) de borde a borde. CERO marcos, bordes, cantos de papel, sombras proyectadas del papel, líneas divisorias, márgenes, números, etiquetas o texto. Nueve celdas iguales. Los dibujos flotan sobre el mismo blanco y sus trazos se desvanecen antes de tocar la celda vecina. Tema: ${category.name}. ${subjects[category.id]} Repite el sujeto con idéntico encuadre, tamaño y posición en las nueve celdas, fiel a la foto en identidad, pose y proporciones. Al superponer cada celda a la foto cuadrada deben coincidir los contornos y las distancias a los bordes, sin recentrar ni cambiar la escala. Si no es un paisaje, omite el fondo de la foto.

Estilo en las nueve celdas: ${style.name}. ${style.prompt} El resultado debe parecer un boceto hecho a mano por un estudiante de dibujo. Mantén el papel blanco y adapta cada indicación de trazo y sombreado a la técnica elegida.

Progresión acumulativa, de izquierda a derecha por filas. Cada celda conserva los trazos de la anterior y añade solo un paso. Fila superior: construcción geométrica muy ligera. Fila central: rasgos y contornos a línea, sin sombra. Fila inferior: añade los tonos y texturas propios de ${style.name} de forma gradual. El último dibujo sigue siendo un boceto con detalles sugeridos, sin difuminado aerografiado ni acabado fotográfico. Pasos: ${stepsFor(category, style.name).join(" ")}`,
  };
}
type Input = ReturnType<typeof request>;
async function detail(r: Response, key: string) {
  let prev: unknown = "";
  try {
    prev = await r.text();
    const j = JSON.parse(String(prev));
    const e = j?.error ?? j?.detail ?? j?.message ?? j;
    prev =
      typeof e === "string"
        ? e
        : typeof e?.message === "string"
          ? e.message
          : JSON.stringify(e);
  } catch {
    /* Si no es JSON se usa el texto tal cual. */
  }
  let text = String(prev ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (key) text = text.split(key).join("[clave oculta]");
  return text.length > 180 ? text.slice(0, 180) + "…" : text;
}
async function remote(
  { name, key, model }: Provider,
  { prompt, photo }: Input,
) {
  const signal = AbortSignal.timeout(120000);
  async function post(
    url: string,
    headers: Record<string, string>,
    body: BodyInit,
  ) {
    const r = await fetch(url, { headers, method: "POST", body, signal });
    if (!r.ok) throw Error(`Error ${r.status}: ${await detail(r, key)}`);
    return r.json();
  }
  if (name === "Google Gemini") {
    const r = await post(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(model) +
        ":generateContent",
      { "x-goog-api-key": key, "Content-Type": "application/json" },
      JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: "image/jpeg",
                  data: photo.split(",")[1],
                },
              },
            ],
          },
        ],
        generationConfig: { responseModalities: ["IMAGE"] },
      }),
    );
    const img = r.candidates[0].content.parts.find(
      (part: { inlineData?: unknown }) => part.inlineData,
    ).inlineData;
    return "data:" + img.mimeType + ";base64," + img.data;
  }
  if (name === "OpenAI Images") {
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("image", await (await fetch(photo)).blob(), "foto.jpg");
    form.append("size", "1024x1024");
    form.append("quality", "medium");
    const r = await post(
      "https://api.openai.com/v1/images/edits",
      { Authorization: "Bearer " + key },
      form,
    );
    return "data:image/png;base64," + r.data[0].b64_json;
  }
  // Nano Banana (edición) recibe la foto en la lista image_urls; Kontext usa image_url.
  const payload = model.includes("nano-banana")
    ? { prompt, image_urls: [photo], aspect_ratio: "1:1" }
    : { prompt, image_url: photo, aspect_ratio: "1:1" };
  const r = await post(
    "https://fal.run/" + model,
    { Authorization: "Key " + key, "Content-Type": "application/json" },
    JSON.stringify(payload),
  );
  const image = await fetch(r.images[0].url, { signal });
  if (!image.ok) throw Error("Sin imagen");
  return URL.createObjectURL(await image.blob());
}
// --- Proxy de IA (Cloudflare Worker) -------------------------------------
// La URL del proxy y el código beta no son claves de API: pueden guardarse en
// el dispositivo. Las claves de fal.ai y OpenAI viven solo en el Worker.
export const proxyUrlKey = "trazo-base.proxy";
export const proxyAccessKey = "trazo-base.acceso";
export type Proxy = { url: string; access: string };
export type Via = "fal" | "openai" | "direct" | "local";
export type Outcome = { via?: Via; source?: string };

/** Acepta solo https (o http en localhost) y quita la barra final. */
export function cleanProxyUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const u = new URL(value.trim());
    const localHost = ["localhost", "127.0.0.1"].includes(u.hostname);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && localHost))
      return "";
    if (u.username || u.password || u.search || u.hash) return "";
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch {
    return "";
  }
}
const stored = (key: string) => {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};
/** Servidor de IA publicado en la cuenta de Cloudflare de Neptali. */
export const defaultProxyUrl =
  "https://trazo-base-proxy.neptali-tattoo.workers.dev";
/** La URL guardada en Ajustes tiene prioridad sobre VITE_PROXY_URL y sobre el servidor publicado. */
export function readProxy(): Proxy {
  const saved = stored(proxyUrlKey).trim();
  return {
    // "sin-servidor" desactiva el servidor por defecto (lo usan las pruebas E2E).
    url:
      saved === "sin-servidor"
        ? ""
        : cleanProxyUrl(saved) ||
          cleanProxyUrl(import.meta.env.VITE_PROXY_URL ?? "") ||
          defaultProxyUrl,
    access: stored(proxyAccessKey).trim(),
  };
}
export function saveProxy({ url, access }: Proxy) {
  try {
    const clean = cleanProxyUrl(url);
    if (clean) localStorage.setItem(proxyUrlKey, clean);
    else localStorage.removeItem(proxyUrlKey);
    if (access.trim()) localStorage.setItem(proxyAccessKey, access.trim());
    else localStorage.removeItem(proxyAccessKey);
  } catch {
    /* Sin almacenamiento se usa solo durante la sesión. */
  }
}
/** Proveedor del proxy para cada proveedor de la app (Gemini directo no pasa por él). */
export const proxyProvider = (name: string) =>
  name === "fal.ai" ? "fal" : name === "OpenAI Images" ? "openai" : undefined;
export const usesProxy = (p: Provider, proxy?: Proxy) =>
  Boolean(proxy?.url && !p.key && proxyProvider(p.name));
export const sendsPhoto = (p: Provider, proxy: Proxy) =>
  p.name !== "Local" && (!!p.key || usesProxy(p, proxy));
export const proxyLabel = (via?: string) =>
  via === "openai" ? "IA · OpenAI" : "IA · Nano Banana 3";

async function viaProxy(
  proxy: Proxy,
  provider: "fal" | "openai",
  { photo, prompt }: Input,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (proxy.access) headers["X-Trazo-Access"] = proxy.access;
  let r: Response;
  try {
    r = await fetch(proxy.url + "/api/generate", {
      method: "POST",
      headers,
      body: JSON.stringify({ photo, prompt, provider }),
      signal: AbortSignal.timeout(150000),
    });
  } catch {
    throw Error("No se pudo conectar con el servidor de IA.");
  }
  if (!r.ok) throw Error(`Error ${r.status}: ${await detail(r, proxy.access)}`);
  const data = (await r.json()) as {
    image?: unknown;
    imageUrl?: unknown;
    provider?: unknown;
  };
  const src =
    typeof data.image === "string" && data.image.startsWith("data:image/")
      ? data.image
      : typeof data.imageUrl === "string" && /^https:\/\//.test(data.imageUrl)
        ? data.imageUrl
        : "";
  if (!src) throw Error("El servidor de IA no devolvió ninguna imagen.");
  return {
    src,
    via: (data.provider === "openai" ? "openai" : "fal") as Via,
  };
}

export async function generate(
  provider: Provider,
  input: Input,
  fail = false,
  proxy?: Proxy,
  outcome?: Outcome,
) {
  const note = (via: Via, source: string) => {
    if (outcome) Object.assign(outcome, { via, source });
  };
  if (provider.name !== "Local" && usesProxy(provider, proxy)) {
    const { src, via } = await viaProxy(
      proxy!,
      proxyProvider(provider.name)!,
      input,
    );
    note(via, proxyLabel(via));
    try {
      return splitSheet(await decode(src));
    } finally {
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    }
  }
  if (!provider.key || provider.name === "Local") {
    if (fail && provider.name !== "Local") throw Error("Fallo de prueba");
    note(
      "local",
      provider.name === "Local" ? "Vista local" : provider.name + " · Demo",
    );
    if (input.category.reference && !input.custom)
      return practiceFrames(input.category);
    return local(input.photo, input.category, input.custom);
  }
  note("direct", provider.name);
  const src = await remote(provider, input);
  try {
    return splitSheet(await decode(src));
  } finally {
    if (src.startsWith("blob:")) URL.revokeObjectURL(src);
  }
}
