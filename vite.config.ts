import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { readdirSync, writeFileSync } from "node:fs";
export default defineConfig(({ mode }) => ({
  base: loadEnv(mode, process.cwd()).VITE_BASE || "/trazo-base/",
  plugins: [
    react(),
    {
      name: "sin-conexion",
      apply: "build",
      writeBundle() {
        const files = readdirSync("dist", {
          recursive: true,
          withFileTypes: true,
        })
          .filter((f) => f.isFile() && f.name !== "sw.js")
          .map(
            (f) => "./" + f.parentPath.replace(/^dist\/?/, "") + "/" + f.name,
          )
          .map((p) => p.replace(".//", "./"));
        writeFileSync(
          "dist/sw.js",
          `
const prefix = 'trazo-' + self.registration.scope + '-';
const version = prefix + '${Date.now()}';
const files = ${JSON.stringify(files)};
const index = './index.html';

self.oninstall = event => event.waitUntil((async () => {
  const cache = await caches.open(version);
  await cache.addAll(files.map(path => new Request(path, { cache: 'reload' })));
  await self.skipWaiting();
})());

self.onactivate = event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== version).map(k => caches.delete(k)));
  await self.clients.claim();
})());

async function serve(request) {
  const cache = await caches.open(version);
  if (request.mode === 'navigate' || new URL(request.url).pathname.endsWith('/index.html')) {
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
        await cache.put(index, response.clone()).catch(() => {});
      }
      if (response.status < 500) return response;
      return await cache.match(index, { ignoreVary: true }) || response;
    } catch {
      return await cache.match(index, { ignoreVary: true }) || Response.error();
    }
  }
  return await cache.match(request, { ignoreVary: true }) || fetch(request);
}

self.onfetch = event => {
  const { request } = event;
  if (request.method === 'GET' && request.url.startsWith(self.registration.scope)) {
    event.respondWith(serve(request));
  }
};
`,
        );
      },
    },
  ],
}));
