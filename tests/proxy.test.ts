import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from "vitest";
import { createCanvas, Image } from "@napi-rs/canvas";
import { categories } from "../src/catalog";
import {
  generate,
  defaults,
  request,
  cleanProxyUrl,
  readProxy,
  saveProxy,
  usesProxy,
  proxyUrlKey,
  proxyAccessKey,
  type Outcome,
} from "../src/providers";

const store = new Map<string, string>();
beforeAll(() => {
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
  vi.stubGlobal("Image", Image);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal("fetch", vi.fn());
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  store.clear();
  vi.mocked(fetch).mockReset();
});

const sheet = () => {
  const c = createCanvas(90, 90);
  c.getContext("2d").fillRect(0, 0, 90, 90);
  return c.toDataURL("image/jpeg");
};
const proxy = {
  url: "https://trazo-base-proxy.example.workers.dev",
  access: "",
};

describe("Configuración del proxy", () => {
  it("acepta solo https o http local y quita la barra final", () => {
    expect(cleanProxyUrl(" https://x.workers.dev/ ")).toBe(
      "https://x.workers.dev",
    );
    expect(cleanProxyUrl("http://127.0.0.1:8787")).toBe(
      "http://127.0.0.1:8787",
    );
    expect(cleanProxyUrl("http://localhost:8787/")).toBe(
      "http://localhost:8787",
    );
    for (const bad of [
      "http://x.example",
      "javascript:alert(1)",
      "x",
      "",
      "https://u:p@x.dev",
      "https://x.dev/?a=1",
    ])
      expect(cleanProxyUrl(bad), bad).toBe("");
  });
  it("guarda y lee la URL y el código beta, y usa VITE_PROXY_URL si no hay nada guardado", () => {
    expect(readProxy()).toEqual({
      url: "https://trazo-base-proxy.neptali-tattoo.workers.dev",
      access: "",
    });
    vi.stubEnv("VITE_PROXY_URL", "https://build.workers.dev/");
    expect(readProxy().url).toBe("https://build.workers.dev");
    saveProxy({ url: "https://guardado.workers.dev/", access: " beta " });
    expect(store.get(proxyUrlKey)).toBe("https://guardado.workers.dev");
    expect(readProxy()).toEqual({
      url: "https://guardado.workers.dev",
      access: "beta",
    });
    saveProxy({ url: "", access: "" });
    expect(store.has(proxyUrlKey) || store.has(proxyAccessKey)).toBe(false);
    vi.unstubAllEnvs();
  });
  it("usa el proxy solo sin clave directa y solo para fal.ai y OpenAI", () => {
    expect(usesProxy(defaults[0], proxy)).toBe(true);
    expect(usesProxy(defaults[1], proxy)).toBe(true);
    expect(usesProxy({ ...defaults[0], key: "directa" }, proxy)).toBe(false);
    expect(usesProxy(defaults[2], proxy)).toBe(false);
    expect(usesProxy(defaults[3], proxy)).toBe(false);
    expect(usesProxy(defaults[0], { url: "", access: "" })).toBe(false);
  });
});

describe("Generación a través del proxy", () => {
  it("envía foto, prompt y proveedor fal, con el código beta, y recorta la lámina", async () => {
    const photo = sheet();
    const input = request(photo, categories[0]);
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        image: photo,
        provider: "fal",
        model: "google/nano-banana-3/edit",
      }),
    );
    const outcome: Outcome = {};
    const frames = await generate(
      defaults[0],
      input,
      false,
      { ...proxy, access: "beta" },
      outcome,
    );
    expect(frames).toHaveLength(9);
    expect(outcome).toEqual({ via: "fal", source: "IA · Nano Banana 3" });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe(proxy.url + "/api/generate");
    const headers = new Headers(init?.headers);
    expect(headers.get("X-Trazo-Access")).toBe("beta");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({
      photo,
      prompt: input.prompt,
      provider: "fal",
    });
  });
  it("descarga la URL de fal.ai y pide openai cuando se elige OpenAI", async () => {
    const photo = sheet();
    const mock = vi.mocked(fetch);
    mock.mockResolvedValueOnce(
      Response.json({
        imageUrl: "https://v3.fal.media/files/l.png",
        provider: "fal",
      }),
    );
    mock.mockResolvedValueOnce(
      new Response(
        createCanvas(90, 90).toBuffer("image/png") as unknown as BodyInit,
      ),
    );
    const original = URL.createObjectURL;
    URL.createObjectURL = () => photo;
    try {
      expect(
        await generate(
          defaults[0],
          request(photo, categories[1]),
          false,
          proxy,
        ),
      ).toHaveLength(9);
    } finally {
      URL.createObjectURL = original;
    }
    expect(mock.mock.calls[1][0]).toBe("https://v3.fal.media/files/l.png");
    mock.mockResolvedValueOnce(
      Response.json({ image: photo, provider: "openai" }),
    );
    const outcome: Outcome = {};
    await generate(
      defaults[1],
      request(photo, categories[1]),
      false,
      proxy,
      outcome,
    );
    expect(JSON.parse(String(mock.mock.calls[2][1]?.body)).provider).toBe(
      "openai",
    );
    expect(outcome.source).toBe("IA · OpenAI");
    expect(
      new Headers(mock.mock.calls[2][1]?.headers).has("X-Trazo-Access"),
    ).toBe(false);
  });
  it("la clave directa tiene prioridad sobre el proxy", async () => {
    const photo = sheet();
    const mock = vi.mocked(fetch);
    mock.mockResolvedValueOnce(
      Response.json({ images: [{ url: "https://v3.fal.media/x" }] }),
    );
    mock.mockResolvedValueOnce(new Response(new Blob()));
    const original = URL.createObjectURL;
    URL.createObjectURL = () => photo;
    try {
      await generate(
        { ...defaults[0], key: "directa" },
        request(photo, categories[0]),
        false,
        proxy,
      );
    } finally {
      URL.createObjectURL = original;
    }
    expect(mock.mock.calls[0][0]).toBe(
      "https://fal.run/google/nano-banana-3/edit",
    );
  });
  it("sin proxy ni clave sigue usando la vista local", async () => {
    const photo = sheet();
    const outcome: Outcome = {};
    expect(
      await generate(
        defaults[0],
        request(photo, categories[0]),
        false,
        { url: "", access: "" },
        outcome,
      ),
    ).toHaveLength(9);
    expect(outcome.via).toBe("local");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("muestra el error del servidor sin el código beta", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json(
        { error: "El código de acceso beta no es correcto." },
        { status: 401 },
      ),
    );
    await expect(
      generate(defaults[0], request(sheet(), categories[0]), false, {
        ...proxy,
        access: "malo",
      }),
    ).rejects.toThrow("Error 401: El código de acceso beta no es correcto.");
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(
      generate(defaults[0], request(sheet(), categories[0]), false, proxy),
    ).rejects.toThrow("No se pudo conectar con el servidor de IA.");
  });
});
