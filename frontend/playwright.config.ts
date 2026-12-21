import { defineConfig } from "@playwright/test";

// A second checkout can run its browser tests beside the first by setting PREVIEW_PORT.
const port = Number(process.env.PREVIEW_PORT ?? 4173);
const url = `http://127.0.0.1:${port}`;

// The specs written before the Plain view describe the builders' words, so they run in the
// Technical view with the tour already done. The specs of the Plain view choose theirs with
// test.use({ storageState }) (see e2e/plain.ts).
const storageState = {
  cookies: [],
  origins: [
    {
      origin: url,
      localStorage: [
        { name: "tailgate.view", value: "technical" },
        { name: "tailgate.tour", value: "done" },
      ],
    },
  ],
};

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  // A loaded CI runner is slower than this machine: generous limits cost time only when a test fails.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // On GitHub Actions a failing test is also an annotation, readable without the job log.
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: url,
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    storageState,
  },
  webServer: {
    command: "npm run preview",
    url,
    reuseExistingServer: false,
  },
});
