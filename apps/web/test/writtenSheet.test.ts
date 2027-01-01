// A sheet edited in the form written back as a file: read again, it's the sheet that was seen.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readBestiary, readSystemFile, type SheetValues } from "@criticaltable/shared";
import { parseSheetJson, type JsonSheet } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { writtenSheet } from "../src/shared/sheet/writtenSheet";
import { gameLists, withGame } from "@criticaltable/shared";

const docs = "../../docs/examples/", text = (f: string) => readFileSync(docs + f, "utf8");
const rulesOf = (f: string) => { const s: any = readSystemFile(text(f)); return withGame(s.actions ?? { lists: [], kinds: [], library: [] }, gameLists(s.targets, s.resources, s.effects)); };
const read = (raw: unknown) => parseSheetJson(JSON.stringify(raw));
const bare = (s: unknown) => JSON.parse(JSON.stringify(s, (k, v) => (k === "id" ? undefined : v)));
const same = (base: JsonSheet, values: SheetValues, rules: any, but: (x: any) => any = x => x) => {
  const raw = writtenSheet(base, values, rules);
  expect(bare(withEdits(read(raw), {}, rules))).toEqual(but(bare(withEdits(base, values, rules))));
  return raw as any;
};

describe.each([["2014", "dnd5e-system.json"], ["2024", "dnd5e-2024-system.json"]])("D&D %s", (year, system) => {
  const rules: any = rulesOf(system), monsters = readBestiary(text(`dnd5e-${year}-bestiary.json`))!.monsters;
  it("writes every monster as it was", () => {
    for (const m of monsters) {
      const raw = same(read(m.sheet), {}, rules);
      expect(JSON.stringify(raw).length).toBeLessThan(JSON.stringify(m.sheet).length * 1.1 + 200);
    }
  });
  it("writes its models as they were", () => {
    for (const m of (readSystemFile(text(system)) as any).models) same(read(m.sheet), {}, rules);
  });
});

it("writes the Pathfinder 2 models as they were", () => {
  for (const m of (readSystemFile(text("pathfinder2-system.json")) as any).models) same(read(m.sheet), {}, rulesOf("pathfinder2-system.json"));
});

describe("what's changed in the form", () => {
  const rules: any = rulesOf("dnd5e-2024-system.json"), goblin = read(readBestiary(text("dnd5e-2024-bestiary.json"))!.monsters.find(m => m.name === "Adult Bronze Dragon")!.sheet);
  const at = (raw: any, title: string, label: string) => raw.sections.find((s: any) => s.title === title).entries.find((e: any) => e.label === label);
  it("goes in the file as it's typed", () => {
    const raw = same(goblin, {
      "Ability scores/Strength|value": "30", "Modifiers/STR|value": "=%Strength-1", "Actions/Rend|c:Damage": "3d10+%STR", "Actions/Rend|c:Hit": "=%STR+5",
      "Skills/Perception|gone": true, "Skills/+a|new": "", "Skills/+a|label": "Nature", "Skills/+a|roll": "+4",
      "Health and defense/AC|label": "Armor", "Actions/Rend|at": "-1",
    }, rules);
    expect(at(raw, "Ability scores", "Strength").value).toBe("30");
    expect(at(raw, "Modifiers", "STR").value).toBe("=%Strength-1");
    expect(at(raw, "Actions", "Rend").cells).toMatchObject({ Hit: "=%STR+5", Damage: "3d10+%STR" });
    expect(at(raw, "Actions", "Rend")).not.toHaveProperty("action");
    expect(at(raw, "Skills", "Perception")).toBeUndefined();
    expect(at(raw, "Skills", "Nature")).toEqual({ label: "Nature", roll: "+4" });
    expect(raw.sections.find((s: any) => s.title === "Actions").entries[0].label).toBe("Rend");
  });
  it("keeps what's typed in a column only the system has", () => {
    const name = rules.kinds.find((k: any) => k.name === "Monster action").fields.map((f: any) => f.name).find((n: string) => !goblin.sections.find(s => s.title === "Actions")!.fields!.some(f => f.name === n));
    const raw = same(goblin, { [`Actions/Rend|c:${name}`]: "2" }, rules);
    expect(at(raw, "Actions", "Rend").cells[name]).toBeDefined();
  });
  const spells = goblin.sections.find(s => s.kind === "Spell")!.title;
  const unnamed = (s: any) => JSON.parse(JSON.stringify(s, (k, v) => (k === "from" && v === "Fireball" ? undefined : v)));
  it("names an entry picked from the system, and writes it whole once it's changed", () => {
    const pick = { [`${spells}/+a|new`]: "", [`${spells}/+a|label`]: "Fireball", [`${spells}/+a|from`]: "Fireball" };
    expect(at(same(goblin, pick, rules), spells, "Fireball")).toEqual({ label: "Fireball", from: "Fireball" });
    const changed = at(same(goblin, { ...pick, [`${spells}/+a|c:Damage`]: "20d6" }, rules, unnamed), spells, "Fireball");
    expect(changed.from).toBeUndefined();
    expect([changed.cells.Damage, !!changed.text]).toEqual(["20d6", true]);
  });
  it("has one picked from the system count from the start", () => {
    const kind = goblin.sections.find(s => s.kind && rules.library.some((x: any) => x.action.kind === s.kind && x.passive?.changes));
    if (!kind) return;
    const x = rules.library.find((x: any) => x.action.kind === kind.kind && x.passive?.changes);
    expect(at(same(goblin, { [`${kind.title}/+a|new`]: "", [`${kind.title}/+a|label`]: x.label, [`${kind.title}/+a|from`]: x.label }, rules), kind.title, x.label)).toMatchObject({ check: true, on: true });
  });
});
