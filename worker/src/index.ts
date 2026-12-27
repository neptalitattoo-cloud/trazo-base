/**
 * Proxy de IA de Trazo Base (Cloudflare Worker).
 *
 * Guarda las claves de fal.ai y OpenAI como secretos del Worker para que la app
 * web y las apps de Capacitor generen láminas sin llevar ninguna clave.
 *
 *   GET  /health        -> { ok: true, providers: { fal, openai } }
 *   POST /api/generate  -> { photo, prompt, provider?: "fal" | "openai" }
 *
 * Nunca registra ni devuelve claves, fotos o prompts.
 */

export interface Env {
  FAL_KEY?: string;
  OPENAI_API_KEY?: string;
  /** Si tiene valor, POST /api/generate exige la cabecera X-Trazo-Access. */
  BETA_ACCESS_CODE?: string;
  /** Orígenes extra separados por comas (opcional). */
  ALLOWED_ORIGINS?: string;
}

const allowedOrigins = [
  "https://neptalitattoo-cloud.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "capacitor://localhost",
  "http://localhost",
];

const FAL_MODEL = "google/nano-banana-3/edit";
const OPENAI_MODEL = "gpt-image-2.6-flare";
/** Tamaño máximo de la foto decodificada. */
const maxPhotoBytes = 4 * 1024 * 1024;
/** Cuerpo máximo: la foto en base64 ocupa ~4/3 más el prompt y el JSON. */
const maxBodyBytes = Math.ceil((maxPhotoBytes * 4) / 3) + 64 * 1024;
const maxPromptChars = 6000;
const providerTimeoutMs = 110_000;
const maxResultBytes = 20 * 1024 * 1024;

class Refusal extends Error {
  readonly status: number;
  readonly headers: Record<string, string>;
  constructor(status: number, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

function origins(env: Env) {
  const extra = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return [...allowedOrigins, ...extra];
}

/** Lista exacta: sin comodines ni sufijos. Sin cabecera Origin (curl, apps nativas) se permite. */
function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (origin === null) return {};
  if (!origins(env).includes(origin))
    throw new Refusal(403, "Este origen no tiene permiso para usar el servidor de Trazo Base.", {
      Vary: "Origin",
    });
  return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

/** Compara resúmenes SHA-256 de longitud fija para que el tiempo no revele aciertos parciales. */
export async function sameSecret(received: string, expected: string) {
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(received), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function requireBeta(request: Request, env: Env) {
  const expected = env.BETA_ACCESS_CODE ?? "";
  if (!expected) return;
  const received = request.headers.get("X-Trazo-Access") ?? "";
  if (!received || !(await sameSecret(received, expected)))
    throw new Refusal(
      401,
      received
        ? "El código de acceso beta no es correcto. Revísalo en Ajustes."
        : "Falta el código de acceso beta. Escríbelo en Ajustes para generar con IA.",
    );
}

/** Lee el cuerpo por partes y corta al superar el límite aunque Content-Length mienta. */
async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/i.test(request.headers.get("Content-Type") ?? ""))
    throw new Refusal(415, "Envía la petición en formato JSON.");
  const tooLarge = new Refusal(413, "La foto supera el límite de 4 MB. Usa una foto más pequeña.");
  if (Number(request.headers.get("Content-Length")) > maxBodyBytes) throw tooLarge;
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBodyBytes) {
      await reader.cancel().catch(() => {});
      throw tooLarge;
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const body: unknown = JSON.parse(text + decoder.decode());
    if (body && typeof body === "object" && !Array.isArray(body))
      return body as Record<string, unknown>;
  } catch {
    /* Se rechaza igual que un JSON que no sea objeto. */
  }
  throw new Refusal(400, "La petición no es un JSON válido.");
}

const photoPattern = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

function decodeBase64(data: string) {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function matchesSignature(bytes: Uint8Array, kind: string) {
  if (kind === "jpeg" || kind === "jpg")
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (kind === "png")
    return (
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
    );
  return (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  );
}

export type Input = { photo: string; prompt: string; provider: "fal" | "openai"; bytes: Uint8Array; mime: string };

export function validate(body: Record<string, unknown>): Input {
  const { photo, prompt, provider } = body;
  if (typeof photo !== "string" || !photo)
    throw new Refusal(400, "Falta la foto. Envía la imagen como data URL.");
  const match = photoPattern.exec(photo);
  if (!match)
    throw new Refusal(400, "La foto debe ser una imagen JPEG, PNG o WebP en formato data URL.");
  const data = match[2];
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  if (Math.floor((data.length * 3) / 4) - padding > maxPhotoBytes)
    throw new Refusal(413, "La foto supera el límite de 4 MB. Usa una foto más pequeña.");
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(data);
  } catch {
    throw new Refusal(400, "La foto no se pudo leer: el contenido base64 no es válido.");
  }
  if (!matchesSignature(bytes, match[1]))
    throw new Refusal(400, "La foto no es una imagen JPEG, PNG o WebP válida.");
  if (typeof prompt !== "string" || !prompt.trim())
    throw new Refusal(400, "Falta el prompt de generación.");
  if (prompt.length > maxPromptChars)
    throw new Refusal(400, `El prompt supera el límite de ${maxPromptChars} caracteres.`);
  if (provider !== undefined && provider !== "fal" && provider !== "openai")
    throw new Refusal(400, 'El proveedor debe ser "fal" u "openai".');
  const mime = match[1] === "jpg" ? "jpeg" : match[1];
  return { photo, prompt, provider: provider ?? "fal", bytes, mime: "image/" + mime };
}

/** Quita cualquier secreto del texto antes de mostrarlo. */
function scrub(text: string, env: Env) {
  let out = text.replace(/\s+/g, " ").trim();
  for (const secret of [env.FAL_KEY, env.OPENAI_API_KEY, env.BETA_ACCESS_CODE])
    if (secret) out = out.split(secret).join("[oculto]");
  return out.length > 160 ? out.slice(0, 160) + "…" : out;
}

async function upstreamDetail(r: Response, env: Env) {
  let text = "";
  try {
    text = await r.text();
    const j = JSON.parse(text);
    const e = j?.error ?? j?.detail ?? j?.message ?? j;
    text = typeof e === "string" ? e : typeof e?.message === "string" ? e.message : JSON.stringify(e);
  } catch {
    /* Si no es JSON se usa el texto tal cual. */
  }
  return scrub(String(text ?? ""), env);
}

function upstreamError(name: string, status: number, detail: string) {
  if (status === 401 || status === 403)
    return new Refusal(502, `${name} rechazó la clave configurada en el servidor (error ${status}).`);
  if (status === 429)
    return new Refusal(429, `${name} está recibiendo demasiadas peticiones o se agotó el saldo. Inténtalo en unos minutos.`);
  if (status === 400 || status === 422)
    return new Refusal(422, `${name} no pudo procesar la foto o el prompt (error ${status})${detail ? ": " + detail : "."}`);
  return new Refusal(502, `${name} respondió con un error ${status}${detail ? ": " + detail : "."}`);
}

async function callProvider(url: string, init: RequestInit, name: string) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(providerTimeoutMs) });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError"))
      throw new Refusal(504, `${name} tardó demasiado en responder. Inténtalo de nuevo.`);
    throw new Refusal(502, `No se pudo conectar con ${name}. Inténtalo de nuevo.`);
  }
}

function toBase64(bytes: Uint8Array) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk)
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

async function withFal(input: Input, env: Env) {
  const r = await callProvider(
    "https://fal.run/" + FAL_MODEL,
    {
      method: "POST",
      headers: { Authorization: "Key " + env.FAL_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: input.prompt, image_urls: [input.photo], aspect_ratio: "1:1" }),
    },
    "fal.ai",
  );
  if (!r.ok) throw upstreamError("fal.ai", r.status, await upstreamDetail(r, env));
  let url: unknown;
  try {
    const data = (await r.json()) as { images?: { url?: unknown }[] };
    url = data?.images?.[0]?.url;
  } catch {
    /* Sin JSON válido. */
  }
  if (typeof url !== "string" || !url)
    throw new Refusal(502, "fal.ai no devolvió ninguna imagen.");
  // fal puede devolver la imagen como data URL si se pide sync_mode; se entrega tal cual.
  if (/^data:image\/(png|jpeg|webp);base64,/.test(url))
    return { image: url, provider: "fal", model: FAL_MODEL };
  if (!/^https:\/\//.test(url))
    throw new Refusal(502, "fal.ai devolvió una dirección de imagen no válida.");
  // v3.fal.media envía cabeceras CORS, así que el navegador puede leer la URL directamente.
  return { imageUrl: url, provider: "fal", model: FAL_MODEL };
}

async function withOpenAI(input: Input, env: Env) {
  const form = new FormData();
  form.append("model", OPENAI_MODEL);
  form.append("prompt", input.prompt);
  form.append("image", new Blob([input.bytes as BlobPart], { type: input.mime }), "foto." + input.mime.slice(6));
  form.append("size", "1024x1024");
  form.append("quality", "medium");
  const r = await callProvider(
    "https://api.openai.com/v1/images/edits",
    { method: "POST", headers: { Authorization: "Bearer " + env.OPENAI_API_KEY }, body: form },
    "OpenAI",
  );
  if (!r.ok) throw upstreamError("OpenAI", r.status, await upstreamDetail(r, env));
  let b64: unknown;
  let url: unknown;
  try {
    const data = (await r.json()) as { data?: { b64_json?: unknown; url?: unknown }[] };
    b64 = data?.data?.[0]?.b64_json;
    url = data?.data?.[0]?.url;
  } catch {
    /* Sin JSON válido. */
  }
  if (typeof b64 === "string" && b64)
    return { image: "data:image/png;base64," + b64, provider: "openai", model: OPENAI_MODEL };
  // Algunos modelos devuelven una URL; se descarga aquí para entregar siempre un data URL.
  if (typeof url === "string" && /^https:\/\//.test(url)) {
    const image = await callProvider(url, { method: "GET" }, "OpenAI");
    const bytes = new Uint8Array(await image.arrayBuffer());
    if (image.ok && bytes.length && bytes.length <= maxResultBytes) {
      const type = image.headers.get("Content-Type")?.split(";")[0] || "image/png";
      return { image: `data:${type};base64,` + toBase64(bytes), provider: "openai", model: OPENAI_MODEL };
    }
  }
  throw new Refusal(502, "OpenAI no devolvió ninguna imagen.");
}

async function generate(request: Request, env: Env) {
  await requireBeta(request, env);
  const input = validate(await readJson(request));
  const fal = Boolean(env.FAL_KEY);
  const openai = Boolean(env.OPENAI_API_KEY);
  if (input.provider === "openai") {
    if (!openai)
      throw new Refusal(503, "El servidor no tiene configurada la clave de OpenAI.");
    return json(200, await withOpenAI(input, env));
  }
  if (!fal) {
    // Sin clave de fal.ai se usa OpenAI como respaldo si está configurado.
    if (openai) return json(200, { ...(await withOpenAI(input, env)), fallback: true });
    throw new Refusal(503, "El servidor no tiene configurada ninguna clave de IA.");
  }
  try {
    return json(200, await withFal(input, env));
  } catch (e) {
    // Respaldo automático: si fal.ai falla y hay clave de OpenAI, se reintenta con OpenAI.
    if (openai && e instanceof Refusal && e.status >= 429) {
      try {
        return json(200, { ...(await withOpenAI(input, env)), fallback: true });
      } catch {
        /* Se informa del fallo original de fal.ai. */
      }
    }
    throw e;
  }
}

async function route(request: Request, env: Env) {
  const { pathname } = new URL(request.url);
  const method = request.method;
  if (pathname === "/health") {
    if (method !== "GET" && method !== "HEAD")
      throw new Refusal(405, "Método no permitido.", { Allow: "GET, HEAD" });
    return json(200, {
      ok: true,
      providers: { fal: Boolean(env.FAL_KEY), openai: Boolean(env.OPENAI_API_KEY) },
      beta: Boolean(env.BETA_ACCESS_CODE),
    });
  }
  if (pathname === "/api/generate") {
    if (method !== "POST") throw new Refusal(405, "Método no permitido.", { Allow: "POST" });
    return generate(request, env);
  }
  throw new Refusal(404, "Ruta no encontrada.");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    let corsHeaders: Record<string, string> = {};
    try {
      corsHeaders = cors(request, env);
      if (request.method === "OPTIONS") {
        const { pathname } = new URL(request.url);
        return new Response(null, {
          status: 204,
          headers: {
            ...corsHeaders,
            "Access-Control-Allow-Methods": pathname === "/api/generate" ? "POST, OPTIONS" : "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, X-Trazo-Access",
            "Access-Control-Max-Age": "86400",
          },
        });
      }
      const response = await route(request, env);
      const headers = new Headers(response.headers);
      for (const [k, v] of Object.entries(corsHeaders)) headers.set(k, v);
      return new Response(response.body, { status: response.status, headers });
    } catch (e) {
      const refusal =
        e instanceof Refusal
          ? e
          : new Refusal(500, "Error interno del servidor de Trazo Base.");
      return json(
        refusal.status,
        { error: refusal.message },
        { ...corsHeaders, ...refusal.headers },
      );
    }
  },
};
