import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/support/globalSetup.ts"],
    setupFiles: ["test/support/env.ts"],
    fileParallelism: false,          // all files share one database
    testTimeout: 15_000,
    hookTimeout: 60_000,
    silent: "passed-only",           // the server logs a lot: only show it for a test that failed
  },
});
