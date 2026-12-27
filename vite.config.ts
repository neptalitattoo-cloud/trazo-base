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
const prefix='trazo-'+self.registration.scope+'-',cache=prefix+'${Date.now()}'
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(${JSON.stringify(files)})))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))
self.onfetch=e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(cache).then(c=>c.match(e.request.mode==='navigate'?'./index.html':e.request.url,{ignoreVary:true})).then(r=>r||fetch(e.request)))}
`,
        );
      },
    },
  ],
}));
