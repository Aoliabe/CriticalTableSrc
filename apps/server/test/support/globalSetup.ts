// Runs once per test run: one MySQL for all files.
import type { TestProject } from "vitest/node";
import { startTestMysql, resetTestDatabase, type DbConfig } from "./mysql";

declare module "vitest" {
  export interface ProvidedContext { db: DbConfig }
}

export default async function setup(project: TestProject) {
  const server = await startTestMysql("unit");
  await resetTestDatabase(server.config);
  project.provide("db", server.config);
  return () => server.stop();
}
