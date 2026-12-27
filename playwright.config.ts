import { existsSync, realpathSync } from "node:fs";
import { defineConfig } from "@playwright/test";
const baseURL =
  "http://127.0.0.1:4281" + (process.env.VITE_BASE || "/trazo-base/");
export default defineConfig({
  testDir: "e2e",
  use: { baseURL, trace: "retain-on-failure" },
  webServer: [
    {
      command: "npm run preview -- --port 4281 --host 127.0.0.1",
      url: baseURL,
    },
    {
      command: "node e2e/proxy-simulado.mjs",
      url: "http://127.0.0.1:8787/health",
    },
  ],
  projects: [
    {
      name: "escritorio",
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
    {
      name: "móvil",
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "iPad",
      use: {
        browserName: "webkit",
        launchOptions: {
          executablePath: existsSync(".cache/webkit")
            ? realpathSync(".cache/webkit")
            : undefined,
        },
        viewport: { width: 1024, height: 768 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
