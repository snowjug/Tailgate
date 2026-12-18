import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

// Builds the GitHub Pages page (VITE_STATIC=1, under the sub-path it has on the web) and drives it
// in a real browser (e2e-static/). The page shows the evidence that
//   python -m tailgate.evidence --export-static public/evidence
// wrote, so `make static-check` exports first and then runs this.
const base = process.env.TAILGATE_BASE ?? "/Tailgate/";
const out = process.env.STATIC_OUT ?? "dist-static";

if (!existsSync("public/evidence/index.json")) {
  console.error(
    "public/evidence/index.json is missing. Export the evidence first (make static-check does):\n" +
      "  python -m tailgate.evidence --export-static frontend/public/evidence",
  );
  process.exit(1);
}

const env = {
  ...process.env,
  VITE_STATIC: "1",
  // The replay's way to the live product, which the Pages workflow also sets.
  VITE_LIVE_URL:
    process.env.VITE_LIVE_URL ??
    "https://tailgate-live.centralindia.cloudapp.azure.com/",
  TAILGATE_BASE: base,
  STATIC_OUT: out,
};

function run(args) {
  const result = spawnSync("npx", args, { stdio: "inherit", env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(["vite", "build", "--outDir", out, "--emptyOutDir"]);
run(["playwright", "test", "-c", "playwright.static.config.ts"]);
