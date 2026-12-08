// Browser smoke test: the real pages and the real backend, on an empty throwaway database.
// It uses its own ports, so it runs fine while your normal dev servers are up.
import { defineConfig } from "@playwright/test";

// not 3100 or 3200: production and homolog listen there on the home PC
const API = Number(process.env.E2E_API_PORT) || 3300, WEB = 5273;

export default defineConfig({
  testDir: "e2e",
  globalTeardown: "./e2e/teardown.ts",
  timeout: 60_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${WEB}`,
    channel: process.env.PW_CHANNEL ?? "chrome",      // the Chrome already installed; "msedge" works too
    viewport: { width: 1400, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "npx ts-node --transpile-only -P tsconfig.json test/support/e2eServer.ts",
      cwd: "apps/server",
      env: { PORT: String(API), APP_URL: `http://localhost:${WEB}` },
      url: `http://127.0.0.1:${API}/api/me`,    // answers 401 once it's up
      timeout: 90_000,
      reuseExistingServer: false,
    },
    {
      command: `npx vite --port ${WEB} --strictPort`,
      cwd: "apps/web",
      env: { API_TARGET: `http://127.0.0.1:${API}` },
      url: `http://localhost:${WEB}/login.html`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
