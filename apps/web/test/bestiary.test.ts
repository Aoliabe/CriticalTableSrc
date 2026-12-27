// Bestiary files: what's read, what's cleaned, the link a system file has to one, and the two D&D ones.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BESTIARY, BESTIARY_FORMAT, DEFAULT_SYSTEM, cleanSystem, onlyParts, partsOf, readBestiary, readSystemFile, systemFile, systemOf } from "@criticaltable/shared";
import { parseSheetJson } from "../src/shared/sheet/json";

const sheet = (name = "Goblin") => ({ format: "criticaltable-sheet", name, sections: [{ title: "A", entries: [{ label: "HP", value: 7 }] }] });
const file = (monsters: unknown[], more = {}) => JSON.stringify({ format: BESTIARY_FORMAT, name: "Mine", system: "Game", monsters, ...more });

describe("a bestiary file", () => {
  it("keeps each monster's sheet as it's written", () => {
    const m = { name: "Goblin", token: "https://example.com/goblin.png", size: "Small", keywords: ["Goblinoid", "CR 1/4"], sheet: sheet() };
    expect(readBestiary(file([m]))).toEqual({ format: BESTIARY_FORMAT, version: 1, name: "Mine", system: "Game", monsters: [m] });
  });
  it("isn't one without its format, its monsters, or when it's too long", () => {
    for (const text of ["{", "[]", "null", file([], { format: "criticaltable-system" }), file([], { monsters: undefined })]) expect(readBestiary(text)).toBeNull();
    expect(readBestiary(" ".repeat(BESTIARY.bytes) + file([]))).toBeNull();
  });
  it("goes by the file's name when it has none", () => expect(readBestiary(file([], { name: "" }), "My monsters.txt")!.name).toBe("My monsters"));
  it("leaves out monsters without a sheet, and takes the sheet's name", () => {
    expect(readBestiary(file([null, "x", { name: "No sheet" }, { name: "Other", sheet: { format: "x", sections: [] } }, { sheet: sheet("Bugbear") }]))!.monsters)
      .toEqual([{ name: "Bugbear", keywords: [], sheet: sheet("Bugbear") }]);
  });
  it("uses each name once", () => {
    const long = "x".repeat(BESTIARY.name), names = readBestiary(file(["Goblin", "goblin", "Goblin 2", "Goblin", long, long].map(name => ({ name, sheet: sheet() }))))!.monsters.map(m => m.name);
    expect(names).toEqual(["Goblin", "goblin 2", "Goblin 2 2", "Goblin 3", long, `${long.slice(0, -2)} 2`]);
  });
  it("cleans keywords, sizes and pictures", () => {
    const one = (m: object) => readBestiary(file([{ sheet: sheet(), ...m }]))!.monsters[0]!;
    expect(one({ keywords: [" Night  elf ", "night elf", "", 3, null, {}] }).keywords).toEqual(["Night elf", "3"]);
    expect(one({ keywords: Array.from({ length: 50 }, (_, i) => `k${i}`) }).keywords).toHaveLength(BESTIARY.keywords);
    expect(one({ keywords: "x" }).keywords).toEqual([]);
    expect([one({ size: 2 }), one({ size: 99 }), one({ size: " " }), one({ size: {} })].map(m => m.size)).toEqual([2, 6, undefined, undefined]);
    expect(one({ token: "https://github.com/a/b/blob/main/g.png" }).token).toBe("https://raw.githubusercontent.com/a/b/main/g.png");
    for (const token of ["http://example.com/a.png", "javascript:alert(1)", "https://", 5]) expect(one({ token })).not.toHaveProperty("token");
  });
});

describe("a system's link to its bestiary", () => {
  const link = "https://example.com/bestiary.json";
  it("is read, written, and can be left unticked", () => {
    const read = readSystemFile(JSON.stringify({ bestiary: link }))!;
    expect(partsOf(read)).toEqual(["bestiary"]);
    const table = systemOf(read, DEFAULT_SYSTEM);
    expect(table.bestiary).toBe(link);
    expect(systemFile("Mine", table, []).bestiary).toBe(link);
    expect(systemOf(onlyParts(read, []), DEFAULT_SYSTEM).bestiary).toBeUndefined();
    expect(systemOf(readSystemFile(JSON.stringify({ rolls: { die: 12 } }))!, table).bestiary).toBe(link);
  });
  it("is dropped when it isn't a link", () => expect(cleanSystem({ bestiary: "monsters.json" })).not.toHaveProperty("bestiary"));
});

describe.each([["2014", "dnd5e-system.json"], ["2024", "dnd5e-2024-system.json"]])("the D&D 5e %s bestiary", (year, systemName) => {
  const at = (path: string) => new URL(`../../../docs/examples/${path}`, import.meta.url), text = (path: string) => readFileSync(at(path), "utf8");
  const raw = JSON.parse(text(`dnd5e-${year}-bestiary.json`)), read = readBestiary(text(`dnd5e-${year}-bestiary.json`))!, system = readSystemFile(text(systemName))!;

  it("is read whole, and its system points to it", () => {
    expect(read).toEqual(raw);
    expect(read.system).toBe(system.name);
    expect(system.bestiary).toMatch(new RegExp(`/docs/examples/dnd5e-${year}-bestiary\\.json$`));
  });
  it("has every example monster as it is in its own file (tools/dnd5e-bestiary/build.mjs)", () => {
    const own = readdirSync(at(`dnd5e-${year}-monsters/`)).map(f => JSON.parse(text(`dnd5e-${year}-monsters/${f}`)));
    const by = new Map(read.monsters.map(m => [m.name, m.sheet]));
    expect(by.size).toBe(own.length);
    for (const s of own) expect(by.get(s.name), s.name).toEqual(s);
  });
  it("gives each a readable sheet, a size of the system, a challenge and a type", () => {
    const sizes = system.actions!.lists.find(l => l.name === system.actions!.sizes)!.options.map(o => o.name);
    for (const m of read.monsters) {
      expect(parseSheetJson(JSON.stringify(m.sheet)).name, m.name).toBe(m.name);
      expect(sizes, m.name).toContain(m.size);
      expect(m.keywords.filter(k => /^CR (\d+|1\/[248])$/.test(k)), m.name).toHaveLength(1);
      expect(m.keywords.length, m.name).toBeGreaterThan(2);
    }
  });
});
