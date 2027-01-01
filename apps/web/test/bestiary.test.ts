// Bestiary files: what's read, what's cleaned, the link a system file has to one, and the two D&D ones.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BESTIARY, BESTIARY_FORMAT, DEFAULT_SYSTEM, MAX_BESTIARIES, bestiariesOf, cleanSystem, onlyParts, partsOf, readBestiary, readSystemFile, ruled, rulesFor, rulesWithWords, systemFile, systemOf, varKey } from "@criticaltable/shared";
import { parseSheetJson } from "../src/shared/sheet/json";
import { sheetWarnings } from "../src/shared/sheet/warnings";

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

describe("what a monster comes with", () => {
  const one = (effects: unknown) => readBestiary(file([{ name: "Ghost", sheet: sheet(), effects }]))!.monsters[0]!.effects;
  it("keeps its effects, what they're told, and whether players see them", () => {
    const own = [{ name: "Weakness", params: { To: "fire", Value: 5 } }, { name: "Aura", shown: true }];
    expect(one(own)).toEqual(own);
    expect(one([{ name: "Aura", shown: "yes", params: [] }])).toEqual([{ name: "Aura" }]);
  });
  it("leaves out what isn't one, and a second of the same name", () => {
    expect(one([null, "x", { name: " " }, { name: "Ward", params: { Value: 1e9, To: {} } }, { name: "ward" }])).toEqual([{ name: "Ward", params: { Value: 999 } }]);
    expect(one([])).toBeUndefined();
    expect(one(Array.from({ length: 30 }, (_, i) => ({ name: `E${i}` })))).toHaveLength(BESTIARY.effects);
  });
  it("a file's credits are kept", () => expect(readBestiary(file([], { credits: "By me" }))!.credits).toBe("By me"));
});

describe("a system's links to its bestiaries", () => {
  const link = "https://example.com/bestiary.json";
  it("is read, written, and can be left unticked", () => {
    const read = readSystemFile(JSON.stringify({ bestiary: link }))!;
    expect(partsOf(read)).toEqual(["bestiaries"]);
    const table = systemOf(read, DEFAULT_SYSTEM);
    expect(table.bestiaries).toEqual([link]);
    expect(systemFile("Mine", table, []).bestiaries).toEqual([link]);
    expect(systemOf(onlyParts(read, []), DEFAULT_SYSTEM).bestiaries).toBeUndefined();
    expect(systemOf(readSystemFile(JSON.stringify({ rolls: { die: 12 } }))!, table).bestiaries).toEqual([link]);
  });
  it("is dropped when it isn't a link", () => expect(cleanSystem({ bestiary: "monsters.json", bestiaries: ["x.json"] })).not.toHaveProperty("bestiaries"));
  it("may be several, each once and up to a number; what the table added stays its own when a system is loaded", () => {
    const many = Array.from({ length: 9 }, (_, i) => `https://example.com/${i}.json`);
    expect(cleanSystem({ bestiaries: [many[0], ...many] }).bestiaries).toEqual(many.slice(0, MAX_BESTIARIES));
    const mine = cleanSystem({ bestiaries: [link], ownBestiaries: [{ link: many[1] }, { asset: 7, title: "Mine" }, { asset: 7 }, { asset: "x" }] });
    expect(mine.ownBestiaries).toEqual([{ link: many[1] }, { asset: 7, title: "Mine" }]);
    const loaded = systemOf(readSystemFile(JSON.stringify({ bestiaries: [many[2]] }))!, mine);
    expect(loaded).toMatchObject({ bestiaries: [many[2]], ownBestiaries: mine.ownBestiaries });
    expect(systemFile("Mine", mine, [])).not.toHaveProperty("ownBestiaries");
    expect(cleanSystem({ bestiaryFile: { asset: 3, title: "Old" } }).ownBestiaries).toEqual([{ asset: 3, title: "Old" }]);     // how it was kept before
  });
  it("are played each once; a copy of one stands for it", () => {
    expect(bestiariesOf({ bestiaries: [link], ownBestiaries: [{ link }] })).toEqual([{ link }]);
    expect(bestiariesOf({ bestiaries: [link], ownBestiaries: [{ asset: 7, title: "Copy", of: link }] })).toEqual([{ asset: 7, title: "Copy", of: link }]);
    const shelf = { asset: 5, title: "Shelf" }, copy = { asset: 7, title: "Copy", of: "#5" };
    expect(bestiariesOf(cleanSystem({ bestiaries: [link, shelf], ownBestiaries: [copy] }))).toEqual([{ link }, copy]);
  });
  it("may name one on the shelf, each once", () => {
    const shelf = { asset: 5, title: "Shelf" }, table = cleanSystem({ bestiaries: [link, { ...shelf, of: link }, { asset: 5 }, { asset: -1 }, 5] });
    expect(table.bestiaries).toEqual([link, shelf]);
    expect(readSystemFile(JSON.stringify(systemFile("Mine", table, [])))!.bestiaries).toEqual([link, shelf]);
  });
});

describe.each([["2014", "dnd5e-system.json"], ["2024", "dnd5e-2024-system.json"]])("the D&D 5e %s bestiary", (year, systemName) => {
  const at = (path: string) => new URL(`../../../docs/examples/${path}`, import.meta.url), text = (path: string) => readFileSync(at(path), "utf8");
  const raw = JSON.parse(text(`dnd5e-${year}-bestiary.json`)), read = readBestiary(text(`dnd5e-${year}-bestiary.json`))!, system = readSystemFile(text(systemName))!;

  it("is read whole, and its system points to it", () => {
    expect(read).toEqual(raw);
    expect(read.system).toBe(system.name);
    expect(system.bestiaries![0]).toMatch(new RegExp(`/docs/examples/dnd5e-${year}-bestiary\\.json$`));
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

describe("the Pathfinder 2 bestiary", () => {
  const text = (path: string) => readFileSync(new URL(`../../../docs/examples/${path}`, import.meta.url), "utf8");
  const raw = text("pathfinder2-bestiary.json"), read = readBestiary(raw)!, system = readSystemFile(text("pathfinder2-system.json"))!, named = (name: string) => read.monsters.find(m => m.name === name)!;
  const cells = (name: string, entry: string) => named(name).sheet.sections.flatMap(s => s.entries).find(e => e.label === entry)!.cells!;

  it("is read whole, and its system points to it", () => {
    expect(read).toEqual(JSON.parse(raw));
    expect(read.system).toBe(system.name);
    expect(read.credits).toContain("ORC License");
    expect(system.bestiaries![0]).toMatch(/\/docs\/examples\/pathfinder2-bestiary\.json$/);
    expect(new Set(read.monsters.map(m => m.id)).size).toBe(read.monsters.length);
  });
  it("gives each a readable sheet, a level, and only sizes, kinds and effects of the system", () => {
    const { lists, sizes, kinds, effects } = system.actions!, options = lists.find(l => l.name === sizes)!.options.map(o => o.name);
    const known = new Map((effects ?? (system as any).effects).map((x: any) => [x.name, (x.params ?? []).map((p: any) => p.name)]));
    for (const m of read.monsters) {
      const sheet = parseSheetJson(JSON.stringify(m.sheet));
      expect(sheet.name, m.name).toBe(m.name);
      expect(options, m.name).toContain(m.size);
      expect(m.keywords.filter(k => /^Level -?\d+$/.test(k)), m.name).toHaveLength(1);
      for (const e of m.effects ?? []) expect(known.get(e.name), `${m.name}: ${e.name}`).toEqual(expect.arrayContaining(Object.keys(e.params ?? {})));
      for (const s of m.sheet.sections) for (const e of s.entries) {
        if (e.action?.kind) expect(kinds.map(k => k.name), m.name).toContain(e.action.kind);
        if (e.cells?.Effect) expect(known.has(String(e.cells.Effect)), `${m.name}, ${e.label}: ${e.cells.Effect}`).toBe(true);
      }
      expect(sheetWarnings(JSON.stringify(m.sheet)), m.name).toEqual([]);
    }
  });
  it("has the numbers of the book", () => {
    expect(named("Barghest").effects).toEqual([{ name: "Weakness", params: { To: "holy", Value: 5 } }, { name: "Resistance", params: { To: "bludgeoning, piercing, slashing", Value: 5, Except: "cold iron" } }]);
    expect(cells("Giant Viper", "Fangs")).toMatchObject({ "Attack with": "Finesse attack", Bonus: 11, Damage: "1d8+3", "Damage type": "piercing" });
    expect(cells("Mummy Guardian", "Choking Pain")).toMatchObject({ Defense: "basic Will", DC: 24, Damage: "3d8", "Damage type": "void" });
  });
  it("gives what a trait or an ability gives: constructs, mindless ones, vampires", () => {
    const row = (name: string, label: string) => String(named(name).sheet.sections.flatMap(s => s.entries).find(e => e.label === label)?.value ?? "");
    expect(row("Animated Armor", "Immunities").split(", ")).toEqual(expect.arrayContaining(["bleed", "mental", "nonlethal attacks", "spirit", "void"]));
    expect(row("Soulbound Homunculus", "Immunities").split(", ")).not.toContain("spirit");
    expect(row("Rat Swarm", "Immunities").split(", ")).toEqual(expect.arrayContaining(["grabbed", "prone", "restrained"]));
    expect(row("Vampire Count", "Resistances")).toBe("physical 7 (except magical silver)");
  });
  it("their effects change the damage they take", () => {
    const { rules, order, highest } = system.targets!;
    const takes = (name: string, amount: number, ...kinds: string[]) => {
      const on = named(name).effects!.map(e => {
        const told = Object.entries(e.params ?? {}), of = (t: string) => Object.fromEntries(told.filter(([, v]) => typeof v === t).map(([k, v]) => [varKey(k), v]));
        return { name: e.name, texts: of("string") as Record<string, string>, vars: of("number") as Record<string, number> };
      });
      return ruled(amount, undefined, "hurt", rulesFor(rulesWithWords(rules!, on), on, kinds, () => null, undefined, highest), order!);
    };
    expect([takes("Vampire Count", 20, "slashing"), takes("Vampire Count", 20, "slashing", "silver"), takes("Vampire Count", 20, "fire"), takes("Vampire Count", 20, "poison")]).toEqual([13, 20, 20, 0]);
    expect([takes("Barghest", 10, "piercing", "cold iron"), takes("Barghest", 10, "piercing", "holy"), takes("Barghest", 10, "piercing")]).toEqual([10, 10, 5]);
    // resistance to all damage, but for some kinds
    expect([takes("Wraith", 20, "slashing"), takes("Wraith", 20, "cold"), takes("Wraith", 20, "vitality"), takes("Wraith", 20, "poison")]).toEqual([15, 15, 20, 0]);
    expect([takes("Animated Armor", 9, "mental"), takes("Animated Armor", 9, "bludgeoning")]).toEqual([0, 9]);
  });
});
