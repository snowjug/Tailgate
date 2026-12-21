import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The owner's demo uses the defaults (5173 and the API on 8000). Another checkout can run beside it
// by setting TAILGATE_PORT and TAILGATE_API. TAILGATE_BASE serves the build under a sub-path.
// The dev server answers this machine only: it fronts the owner-level API, which has no access
// control. A tunnel to localhost (ssh -L 5173:localhost:5173) still reaches it.
const api = process.env.TAILGATE_API ?? "http://127.0.0.1:8000";

// Where this build is published, for the address a link preview and a search engine are given: the
// live site, or the offline replay on GitHub Pages (the static build). TAILGATE_SITE overrides it.
const site =
  process.env.TAILGATE_SITE ??
  (process.env.VITE_STATIC === "1"
    ? "https://snowjug.github.io/Tailgate/"
    : "https://tailgate-live.centralindia.cloudapp.azure.com/");

export default defineConfig({
  base: process.env.TAILGATE_BASE ?? "/",
  plugins: [
    react(),
    {
      name: "site-address",
      transformIndexHtml: (html) => html.replaceAll("%SITE%", site),
    },
  ],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.TAILGATE_PORT ?? 5173),
    proxy: { "/api": api },
  },
  preview: {
    host: "127.0.0.1",
    port: Number(process.env.PREVIEW_PORT ?? 4173),
    strictPort: true,
    // The browser tests must never reach a backend that happens to be running on this machine.
    proxy: {},
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          graph: ["@xyflow/react"],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    pool: "forks",
    maxWorkers: 1,
    // Longer than the 5 s that Testing Library waits for async UI, so a slow runner reports the
    // missing element and not a bare timeout.
    testTimeout: 20_000,
    // Hooks in definition order: the shared cleanup unmounts before a file's afterEach unstubs
    // its globals, so an effect that is still pending never meets a half-restored window.
    sequence: { hooks: "list" },
    // On GitHub Actions a failing test is also an annotation, readable without the job log.
    reporters: process.env.GITHUB_ACTIONS
      ? ["default", "github-actions"]
      : ["default"],
  },
});
