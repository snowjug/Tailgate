import { defineConfig } from "@playwright/test";

// The GitHub Pages build, served from the sub-path it has on the web. `npm run static` builds it
// into dist-static and runs this; the Pages workflow points STATIC_OUT at the folder it publishes.
const port = Number(process.env.STATIC_PORT ?? 4190);
const base = process.env.TAILGATE_BASE ?? "/Tailgate/";
const url = `http://127.0.0.1:${port}${base}`;

export default defineConfig({
  testDir: "./e2e-static",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: url,
    viewport: { width: 1280, height: 720 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npx vite preview --outDir ${process.env.STATIC_OUT ?? "dist-static"}`,
    env: { VITE_STATIC: "1", TAILGATE_BASE: base, PREVIEW_PORT: String(port) },
    url,
    reuseExistingServer: false,
  },
});
