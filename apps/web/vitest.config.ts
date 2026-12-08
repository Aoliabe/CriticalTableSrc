import { defineConfig } from "vitest/config";

// only arithmetic and rules: what needs a browser is tested in one (e2e)
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
