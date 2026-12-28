import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker, { type Env } from "./index";

const allowedOrigins = [
  "https://neptalitattoo-cloud.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "capacitor://localhost",
  "http://localhost",
];
const maxPhotoBytes = 4 * 1024 * 1024;

const app = "https://neptalitattoo-cloud.github.io";
// JPEG mínimo: firma FF D8 FF seguida de datos.
const jpeg = "data:image/jpeg;base64," + btoa("\xff\xd8\xff\xe0" + "\0".repeat(64));
const png = "data:image/png;base64," + btoa("\x89PNG\r\n\x1a\n" + "\0".repeat(64));
const env: Env = { FAL_KEY: "clave-fal-prueba", OPENAI_API_KEY: "clave-openai-prueba" };
const sheet = "https://v3.fal.media/files/lamina.png";

function call(path: string, init: RequestInit = {}, e: Env = env) {
  return worker.fetch(new Request("https://trazo-base-proxy.example" + path, init), e);
}
function post(body: unknown, headers: Record<string, string> = {}, e: Env = env) {
  return call(
    "/api/generate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: app, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    e,
  );
}
const ok = (body: unknown = { photo: jpeg, prompt: "Lámina de prueba" }) => post(body);

let mock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mock = vi.fn();
  vi.stubGlobal("fetch", mock);
});
afterEach(() => vi.unstubAllGlobals());

function falOk() {
  mock.mockResolvedValueOnce(Response.json({ images: [{ url: sheet }] }));
}
function openaiOk() {
  mock.mockResolvedValueOnce(Response.json({ data: [{ b64_json: "AAAA" }] }));
}

describe("Salud y rutas", () => {
  it("GET /health indica qué claves hay sin revelarlas", async () => {
    const r = await call("/health", { headers: { Origin: app } });
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(JSON.parse(text)).toEqual({ ok: true, providers: { fal: true, openai: true }, beta: false });
    expect(text).not.toContain("clave-");
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe(app);
    const partial = await (await call("/health", {}, { OPENAI_API_KEY: "x", BETA_ACCESS_CODE: "b" })).json();
    expect(partial).toEqual({ ok: true, providers: { fal: false, openai: true }, beta: true });
  });
  it("rechaza rutas y métodos desconocidos con mensajes claros", async () => {
    expect((await call("/otra", { headers: { Origin: app } })).status).toBe(404);
    const get = await call("/api/generate", { headers: { Origin: app } });
    expect([get.status, get.headers.get("Allow")]).toEqual([405, "POST"]);
    expect(await get.json()).toEqual({ error: "Método no permitido." });
    expect((await call("/health", { method: "POST" })).status).toBe(405);
  });
});

describe("CORS", () => {
  it("admite exactamente los orígenes de la lista", async () => {
    expect(allowedOrigins).toEqual([
      "https://neptalitattoo-cloud.github.io",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "capacitor://localhost",
      "http://localhost",
    ]);
    for (const Origin of allowedOrigins) {
      const r = await call("/health", { headers: { Origin } });
      expect(r.headers.get("Access-Control-Allow-Origin"), Origin).toBe(Origin);
      expect(r.headers.get("Vary")).toBe("Origin");
    }
    const extra = await call("/health", { headers: { Origin: "https://beta.example" } }, { ...env, ALLOWED_ORIGINS: "https://beta.example" });
    expect(extra.headers.get("Access-Control-Allow-Origin")).toBe("https://beta.example");
  });
  it("rechaza otros orígenes sin cabecera CORS", async () => {
    for (const Origin of ["https://malo.example", "https://neptalitattoo-cloud.github.io.malo.example", "http://localhost:4173", "null"]) {
      const r = await call("/health", { headers: { Origin } });
      expect(r.status, Origin).toBe(403);
      expect(r.headers.get("Access-Control-Allow-Origin"), Origin).toBeNull();
    }
    const gen = await post({ photo: jpeg, prompt: "x" }, { Origin: "https://malo.example" });
    expect(gen.status).toBe(403);
    expect(mock).not.toHaveBeenCalled();
  });
  it("responde a la consulta previa y añade CORS también en los errores", async () => {
    const pre = await call("/api/generate", {
      method: "OPTIONS",
      headers: { Origin: app, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,x-trazo-access" },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(pre.headers.get("Access-Control-Allow-Headers")).toContain("X-Trazo-Access");
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe(app);
    const bad = await post("{no json");
    expect(bad.status).toBe(400);
    expect(bad.headers.get("Access-Control-Allow-Origin")).toBe(app);
  });
});

describe("Código de acceso beta", () => {
  const beta = { ...env, BETA_ACCESS_CODE: "codigo-beta-123" };
  it("exige la cabecera X-Trazo-Access cuando hay código configurado", async () => {
    const missing = await post({ photo: jpeg, prompt: "x" }, {}, beta);
    expect(missing.status).toBe(401);
    expect((await missing.json()).error).toMatch(/Falta el código de acceso beta/);
    expect(missing.headers.get("Access-Control-Allow-Origin")).toBe(app);
    for (const wrong of ["otro", "codigo-beta-1234", "codigo-beta-12", ""]) {
      const r = await post({ photo: jpeg, prompt: "x" }, { "X-Trazo-Access": wrong }, beta);
      expect(r.status, wrong).toBe(401);
    }
    expect(mock).not.toHaveBeenCalled();
  });
  it("acepta el código correcto y no lo exige si no está configurado", async () => {
    falOk();
    const r = await post({ photo: jpeg, prompt: "x" }, { "X-Trazo-Access": "codigo-beta-123" }, beta);
    expect(r.status).toBe(200);
    falOk();
    expect((await ok()).status).toBe(200);
  });
  it("no pide código para /health", async () => {
    expect((await call("/health", {}, beta)).status).toBe(200);
  });
});

describe("Validación", () => {
  it.each([
    [{ prompt: "x" }, 400, /Falta la foto/],
    [{ photo: "https://ejemplo.invalid/foto.jpg", prompt: "x" }, 400, /data URL/],
    [{ photo: "data:image/gif;base64,R0lGODlh", prompt: "x" }, 400, /data URL/],
    [{ photo: "data:image/jpeg;base64," + btoa("no es una imagen"), prompt: "x" }, 400, /no es una imagen JPEG/],
    [{ photo: jpeg }, 400, /Falta el prompt/],
    [{ photo: jpeg, prompt: "   " }, 400, /Falta el prompt/],
    [{ photo: jpeg, prompt: "x".repeat(6001) }, 400, /6000 caracteres/],
    [{ photo: jpeg, prompt: "x", provider: "gemini" }, 400, /proveedor/],
  ])("rechaza %j con %i", async (body, status, message) => {
    const r = await post(body);
    expect(r.status).toBe(status);
    expect((await r.json()).error).toMatch(message);
    expect(mock).not.toHaveBeenCalled();
  });
  it("rechaza cuerpos que no son JSON o no son objeto", async () => {
    expect((await post("{roto")).status).toBe(400);
    expect((await post([1, 2])).status).toBe(400);
    const r = await call("/api/generate", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "x" });
    expect(r.status).toBe(415);
  });
  it("rechaza fotos de más de 4 MB", async () => {
    const big = "data:image/jpeg;base64," + btoa("\xff\xd8\xff") + "A".repeat(Math.ceil(((maxPhotoBytes + 3) * 4) / 3));
    const r = await post({ photo: big, prompt: "x" });
    expect(r.status).toBe(413);
    expect((await r.json()).error).toMatch(/4 MB/);
    const declared = await call("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": String(maxPhotoBytes * 3) },
      body: JSON.stringify({ photo: jpeg, prompt: "x" }),
    });
    expect(declared.status).toBe(413);
    expect(mock).not.toHaveBeenCalled();
  });
  it("acepta PNG", async () => {
    falOk();
    expect((await post({ photo: png, prompt: "x" })).status).toBe(200);
  });
});

describe("Proveedores", () => {
  it("usa fal.ai Nano Banana 3 por defecto con image_urls y devuelve la URL", async () => {
    falOk();
    const r = await ok();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ imageUrl: sheet, provider: "fal", model: "google/nano-banana-3/edit" });
    const [url, init] = mock.mock.calls[0];
    expect(url).toBe("https://fal.run/google/nano-banana-3/edit");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe("Key clave-fal-prueba");
    expect(JSON.parse(init.body)).toEqual({ prompt: "Lámina de prueba", image_urls: [jpeg], aspect_ratio: "1:1" });
  });
  it("entrega un data URL si fal.ai devuelve la imagen incrustada", async () => {
    mock.mockResolvedValueOnce(Response.json({ images: [{ url: "data:image/png;base64,AAAA" }] }));
    expect(await (await ok()).json()).toEqual({ image: "data:image/png;base64,AAAA", provider: "fal", model: "google/nano-banana-3/edit" });
  });
  it("llama a OpenAI con quality medium, 1024x1024 y la foto como archivo", async () => {
    openaiOk();
    const r = await post({ photo: jpeg, prompt: "Lámina", provider: "openai" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ image: "data:image/png;base64,AAAA", provider: "openai", model: "gpt-image-2.6-flare" });
    const [url, init] = mock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/images/edits");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer clave-openai-prueba");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("gpt-image-2.6-flare");
    expect(form.get("quality")).toBe("medium");
    expect(form.get("size")).toBe("1024x1024");
    expect(form.get("prompt")).toBe("Lámina");
    const file = form.get("image") as File;
    expect(file.type).toBe("image/jpeg");
    expect(new Uint8Array(await file.arrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xff, 0xd8, 0xff]));
  });
  it("descarga la imagen si OpenAI devuelve una URL", async () => {
    mock.mockResolvedValueOnce(Response.json({ data: [{ url: "https://cdn.openai.example/i.png" }] }));
    mock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/png" } }));
    expect(await (await post({ photo: jpeg, prompt: "x", provider: "openai" })).json()).toMatchObject({
      image: "data:image/png;base64,AQID",
      provider: "openai",
    });
  });
  it.each([429, 503])("usa OpenAI como respaldo si fal.ai responde %i", async (status) => {
    mock.mockResolvedValueOnce(Response.json({ detail: "no disponible" }, { status }));
    openaiOk();
    expect(await (await ok()).json()).toMatchObject({
      provider: "openai", model: "gpt-image-2.6-flare", fallback: true,
    });
    expect(mock.mock.calls.map(([url]) => url)).toEqual([
      "https://fal.run/google/nano-banana-3/edit",
      "https://api.openai.com/v1/images/edits",
    ]);
    expect(mock.mock.calls[1][1].body.get("quality")).toBe("medium");
  });
  it("usa OpenAI como respaldo si fal.ai no tiene clave", async () => {
    openaiOk();
    const noFal = await post({ photo: jpeg, prompt: "x" }, {}, { OPENAI_API_KEY: "clave-openai-prueba" });
    expect(await noFal.json()).toMatchObject({ provider: "openai", fallback: true });
  });
  it("no reintenta con OpenAI si fal.ai rechaza la foto", async () => {
    mock.mockResolvedValueOnce(Response.json({ detail: "imagen no válida" }, { status: 422 }));
    const r = await ok();
    expect(r.status).toBe(422);
    expect(mock).toHaveBeenCalledTimes(1);
  });
});

describe("Errores", () => {
  it("avisa si falta la clave del proveedor pedido", async () => {
    const r = await post({ photo: jpeg, prompt: "x", provider: "openai" }, {}, { FAL_KEY: "f" });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toMatch(/clave de OpenAI/);
    const none = await post({ photo: jpeg, prompt: "x" }, {}, {});
    expect(none.status).toBe(503);
    expect(mock).not.toHaveBeenCalled();
  });
  it("traduce los errores del proveedor sin revelar claves", async () => {
    const only = { FAL_KEY: "clave-fal-prueba" };
    mock.mockResolvedValueOnce(new Response("Invalid key clave-fal-prueba", { status: 401 }));
    const auth = await post({ photo: jpeg, prompt: "x" }, {}, only);
    expect(auth.status).toBe(502);
    const authText = JSON.stringify(await auth.json());
    expect(authText).toMatch(/rechazó la clave/);
    expect(authText).not.toContain("clave-fal-prueba");
    mock.mockResolvedValueOnce(Response.json({ detail: "saldo clave-fal-prueba" }, { status: 429 }));
    const limit = await post({ photo: jpeg, prompt: "x" }, {}, only);
    expect(limit.status).toBe(429);
    expect(JSON.stringify(await limit.json())).not.toContain("clave-fal-prueba");
    mock.mockResolvedValueOnce(Response.json({ images: [] }));
    const empty = await post({ photo: jpeg, prompt: "x" }, {}, only);
    expect(empty.status).toBe(502);
    expect((await empty.json()).error).toMatch(/no devolvió ninguna imagen/);
    mock.mockRejectedValueOnce(Object.assign(new Error("t"), { name: "TimeoutError" }));
    expect((await post({ photo: jpeg, prompt: "x" }, {}, only)).status).toBe(504);
    mock.mockRejectedValueOnce(new TypeError("network"));
    expect((await post({ photo: jpeg, prompt: "x" }, {}, only)).status).toBe(502);
  });
});
