import { decode, local, splitSheet } from "../engine";
import type { Category } from "../catalog";
export const models = [
  "gemini-nano-banana-3",
  "gemini-3.1-flash-image",
  "gemini-3-pro-image",
];
export const defaults = [
  { name: "Google Gemini", model: models[0], usd: 0.07 },
  { name: "OpenAI Images", model: "gpt-image-2.6-flare", usd: 0.08 },
  { name: "fal.ai", model: "fal-ai/flux-pro/kontext", usd: 0.04 },
  { name: "Local", model: "Lápiz", usd: 0 },
].map((p) => ({ ...p, key: "" }));
export type Provider = (typeof defaults)[number];
export function request(photo: string, category: Category) {
  return {
    photo,
    category,
    prompt: `Crea una lámina cuadrada de 3 × 3 celdas iguales, sin márgenes, líneas divisorias ni texto. Repite el sujeto de la foto con idéntico encuadre en las nueve celdas. Tema: ${category.name}. Muestra la progresión acumulativa a lápiz sobre blanco, de izquierda a derecha por filas: ${category.steps.join(" ")}`,
  };
}
type Input = ReturnType<typeof request>;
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
    if (!r.ok) throw Error("Error del proveedor");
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
    const r = await post(
      "https://api.openai.com/v1/images/edits",
      { Authorization: "Bearer " + key },
      form,
    );
    return "data:image/png;base64," + r.data[0].b64_json;
  }
  const r = await post(
    "https://fal.run/" + model,
    { Authorization: "Key " + key, "Content-Type": "application/json" },
    JSON.stringify({ prompt, image_url: photo, aspect_ratio: "1:1" }),
  );
  const image = await fetch(r.images[0].url, { signal });
  if (!image.ok) throw Error("Sin imagen");
  return URL.createObjectURL(await image.blob());
}
export async function generate(provider: Provider, input: Input, fail = false) {
  if (!provider.key || provider.name === "Local") {
    if (fail && provider.name !== "Local") throw Error("Fallo de prueba");
    return local(input.photo, input.category);
  }
  const src = await remote(provider, input);
  try {
    return splitSheet(await decode(src));
  } finally {
    if (src.startsWith("blob:")) URL.revokeObjectURL(src);
  }
}
