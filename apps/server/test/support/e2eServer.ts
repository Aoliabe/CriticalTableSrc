// e2eServer.ts — the real backend on an empty throwaway database, for the browser smoke test
// (started by playwright.config.ts).
import { startTestMysql, resetTestDatabase, useTestEnv } from "./mysql";

async function main() {
  const db = await startTestMysql("e2e");
  await resetTestDatabase(db.config);
  useTestEnv(db.config);
  // loaded only now, so the server's modules see the test settings
  const { ensureSchema } = await import("../../src/schema");
  const { createServerApp } = await import("../../src/app");
  const { fakeGoogle } = await import("./fakeGoogle");
  const { fakeDiscord, fakeHooks, fakeWebhooks } = await import("./fakeDiscord");
  await ensureSchema();
  const port = Number(process.env.PORT) || 3100;
  const server = createServerApp({ google: fakeGoogle, discord: fakeDiscord, webhooks: fakeWebhooks });
  server.app.get("/api/test/discord", (_req, res) => { res.json(fakeHooks.posts); });
  server.httpServer.listen(port, "127.0.0.1", () => console.log(`Test backend on http://127.0.0.1:${port}`));
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => { db.stop().finally(() => process.exit(0)); });
}

main().catch(err => { console.error(err); process.exit(1); });
