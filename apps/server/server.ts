// server.ts — starts the backend: builds the app (src/app.ts), updates the schema and listens.
import { createServerApp } from "./src/app";
import { ensureSchema } from "./src/schema";

const { httpServer, startJobs, loadLogins, flush } = createServerApp();

ensureSchema()
  .then(loadLogins)
  .then(startJobs)              // they need the tables to exist
  .catch(err => console.error("Could not update the database schema:", err));

// write any scene changes still waiting (they're batched for ~1.5 s) before the process exits
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.once(sig, () => { flush().finally(() => process.exit(0)); });
}

const PORT = Number(process.env.PORT) || 3000;
httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
