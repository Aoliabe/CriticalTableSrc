// The backend's layers: who may know whom. Keeps the parts replaceable as the project grows (see the README).
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const SRC = path.join(__dirname, "../src");
const files = (fs.readdirSync(SRC, { recursive: true }) as string[])
  .map(f => f.replace(/\\/g, "/")).filter(f => f.endsWith(".ts"));

/** What a file uses while running (types don't count: they only describe). */
function imports(file: string): string[] {
  const text = fs.readFileSync(path.join(SRC, file), "utf8");
  return [...text.matchAll(/^import (?!type\b)[^;]*?"([^"]+)";/gm)].map(m =>
    m[1]!.startsWith(".") ? path.posix.join(path.posix.dirname(file), m[1]!) : m[1]!);
}
const breaks = (which: RegExp, forbidden: RegExp) =>
  files.filter(f => which.test(f)).flatMap(f => imports(f).filter(i => forbidden.test(i)).map(i => `${f} uses ${i}`));

describe("the layers", () => {
  it("finds the features", () => {
    for (const f of ["characters", "sessions", "scene", "tokens", "library", "cloud", "friends", "accounts", "chat", "fight"])
      expect(files.some(x => x.startsWith(`features/${f}/`)), f).toBe(true);
  });

  it("services hold the rules: no web, no sockets, no database", () => {
    expect(breaks(/\.(service|rules)\.ts$/, /^(express|socket\.io|mysql2)|core\/(http|auth|db)$|\.repository$/)).toEqual([]);
  });

  it("repositories hold the SQL, and only they and the schema use the database", () => {
    expect(breaks(/\.repository\.ts$/, /^(express|socket\.io)|core\/(http|socket|live|errors)$|\.service$/)).toEqual([]);
    const sql = files.filter(f => /\b(SELECT\s+.*\bFROM\b|INSERT (IGNORE )?INTO|DELETE FROM|UPDATE \w+ SET)\b/.test(fs.readFileSync(path.join(SRC, f), "utf8")));
    expect(sql.filter(f => !/\.repository\.ts$|^schema\.ts$/.test(f))).toEqual([]);
  });

  it("routes and sockets only pass things on", () => {
    expect(breaks(/\.(routes|sockets)\.ts$/, /^mysql2|core\/db$|\.repository$/)).toEqual([]);
  });

  it("features don't reach into each other: app.ts puts them together", () => {
    const reach = files.filter(f => f.startsWith("features/")).flatMap(f =>
      imports(f).filter(i => i.startsWith("features/") && i.split("/")[1] !== f.split("/")[1]).map(i => `${f} uses ${i}`));
    expect(reach).toEqual([]);
  });

  it("the core knows no feature", () => {
    expect(breaks(/^core\//, /^features\//)).toEqual([]);
  });
});
