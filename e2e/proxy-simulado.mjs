import { createCanvas } from "@napi-rs/canvas";
// Servidor local que ejecuta el Worker real de Trazo Base con proveedores simulados.
// Así las pruebas E2E recorren el proxy de verdad (CORS, código beta, validación)
// sin llamar a fal.ai ni a OpenAI y sin usar ninguna clave real.
import { createServer } from "node:http";
import worker from "../worker/src/index.ts";

const canvas = createCanvas(300, 300);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "white";
ctx.fillRect(0, 0, 300, 300);
ctx.strokeStyle = "#333";
// Pasos distinguibles después de recortar la lámina.
for (let i = 0; i < 9; i++)
  ctx.strokeRect((i % 3) * 100 + 20, Math.floor(i / 3) * 100 + 20, 20 + i * 5, 60);
const sheet = canvas.toBuffer("image/png");
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://fal.run/"))
    return Response.json({ images: [{ url: "data:image/png;base64," + sheet.toString("base64") }] });
  if (u.startsWith("https://api.openai.com/"))
    return Response.json({ data: [{ b64_json: sheet.toString("base64") }] });
  return new Response("no simulado", { status: 404 });
};
const env = {
  FAL_KEY: "simulada-fal",
  OPENAI_API_KEY: "simulada-openai",
  BETA_ACCESS_CODE: "codigo-beta",
  // Origen del servidor de vista previa de Playwright.
  ALLOWED_ORIGINS: "http://127.0.0.1:4281",
};
createServer(async (req, res) => {
  if (req.url === "/lamina.png") {
    res.writeHead(200, { "Content-Type": "image/png", "Access-Control-Allow-Origin": "*" });
    res.end(sheet);
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers))
    if (typeof v === "string") headers.set(k, v);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const response = await worker.fetch(
    new Request("http://127.0.0.1:8787" + req.url, {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
    }),
    env,
  );
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(8787, "127.0.0.1");
