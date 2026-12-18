/// <reference types="vite/client" />

interface ImportMetaEnv {
  // "1" in the GitHub Pages build: no backend, recorded runs and exported evidence only.
  readonly VITE_STATIC?: string;
  // Where the live product runs; the Pages build links to it. Empty for a build that is live itself.
  readonly VITE_LIVE_URL?: string;
}
