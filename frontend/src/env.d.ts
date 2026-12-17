/// <reference types="vite/client" />

interface ImportMetaEnv {
  // "1" in the GitHub Pages build: no backend, recorded runs and exported evidence only.
  readonly VITE_STATIC?: string;
}
