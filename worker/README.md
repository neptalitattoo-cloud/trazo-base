# Proxy de IA de Trazo Base (Cloudflare Worker)

Servidor pequeño que guarda las claves de **fal.ai** y **OpenAI** como secretos de Cloudflare. Así [Trazo Base](https://neptalitattoo-cloud.github.io/trazo-base/) puede generar láminas de 9 pasos desde el móvil o el iPad sin escribir ninguna clave en el navegador.

**Estado: preparado y probado, todavía sin desplegar.**

## Rutas

| Ruta | Qué hace |
| --- | --- |
| `GET /health` | `{ "ok": true, "providers": { "fal": true, "openai": true }, "beta": false }`. Solo indica si hay claves, nunca su valor. |
| `POST /api/generate` | Recibe `{ photo, prompt, provider?: "fal" \| "openai" }` y devuelve la lámina. |

Respuestas de `POST /api/generate`:

- fal.ai (por defecto): `{ "imageUrl": "https://v3.fal.media/…", "provider": "fal", "model": "google/nano-banana-3/edit" }`. `v3.fal.media` envía cabeceras CORS, así que la app descarga la imagen directamente. Si fal.ai devuelve la imagen incrustada, llega como `image` (data URL).
- OpenAI: `{ "image": "data:image/png;base64,…", "provider": "openai", "model": "gpt-image-2.6-flare" }`, con `quality: "medium"` y `size: "1024x1024"`.
- Si fal.ai falla (error 429 o 5xx) o no tiene clave, y hay clave de OpenAI, se reintenta con OpenAI y la respuesta incluye `"fallback": true`.
- Errores: `{ "error": "mensaje en español" }` con el código HTTP correspondiente (400, 401, 403, 405, 413, 415, 422, 429, 502, 503, 504). Nunca incluyen claves.

## Seguridad

- **CORS estricto:** solo `https://neptalitattoo-cloud.github.io`, `http://localhost:5173`, `http://127.0.0.1:5173`, `capacitor://localhost` y `http://localhost`. Se pueden añadir orígenes con la variable `ALLOWED_ORIGINS` (separados por comas).
- **Código beta opcional:** si existe el secreto `BETA_ACCESS_CODE`, cada `POST /api/generate` debe llevar la cabecera `X-Trazo-Access` con ese código. Se compara en tiempo constante (SHA-256). Sin él responde 401.
- **Validación:** la foto debe ser un data URL JPEG, PNG o WebP con firma válida y de hasta 4 MB; el prompt, de 1 a 6000 caracteres; el cuerpo se lee por partes y se corta al superar el límite.
- CORS no impide llamadas desde fuera del navegador (curl, scripts). Para la beta, configura `BETA_ACCESS_CODE`.

## Despliegue (cuando Cloudflare esté conectado)

Desde esta carpeta, sin escribir ninguna clave en archivos ni en la línea de comandos:

```bash
cd /workspace/trazo-base/worker
npm install                      # instala wrangler, typescript y vitest
npx wrangler whoami              # comprueba la sesión; si no hay, npx wrangler login
npx wrangler deploy
npx wrangler secret put FAL_KEY
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put BETA_ACCESS_CODE   # recomendado para la beta
```

`wrangler deploy` imprime la URL, por ejemplo `https://trazo-base-proxy.<subdominio>.workers.dev`. Compruébala:

```bash
curl https://trazo-base-proxy.<subdominio>.workers.dev/health
```

Después, en la app: **Ajustes → Servidor de IA (proxy)** → pega la URL y el código beta → **Guardar servidor**. También se puede fijar para todos compilando con `VITE_PROXY_URL=https://trazo-base-proxy.<subdominio>.workers.dev`.

Para probar en local: `npx wrangler dev` (lee los secretos de `.dev.vars`, que Git ignora) y usa `http://127.0.0.1:8787` como URL del servidor.

## Pruebas

```bash
cd /workspace/trazo-base/worker
npm test        # Vitest, con fal.ai y OpenAI simulados
npm run check   # tipos
```

Las pruebas E2E de la app (`npx playwright test` desde la raíz) levantan este mismo Worker en `e2e/proxy-simulado.mjs`.
