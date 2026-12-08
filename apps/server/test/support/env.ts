// Runs in each test file before its imports, so the server's modules only ever see the test database.
import { inject } from "vitest";
import { useTestEnv } from "./mysql";

useTestEnv(inject("db"));
