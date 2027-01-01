// What a sheet's file says that the app doesn't read.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sheetWarnings } from "../src/shared/sheet/warnings";
import { SHEET_FORMAT } from "../src/shared/sheet/json";

const of = (entries: unknown[], section: object = {}, sheet: object = {}) =>
  sheetWarnings(JSON.stringify({ format: SHEET_FORMAT, name: "T", ...sheet, sections: [{ title: "S", ...section, entries }] }))
    .map(w => `${w.at}|${w.field}|${w.why}${w.meant ? `|${w.meant}` : ""}`);

describe("what wasn't read of a sheet's file", () => {
  it("names a misspelled field, and the one it looks like", () => {
    expect(of([{ label: "Sword", kind: "attack", damage: "1d8", treat: 19, notes: "x", resource: "PM", zzz: 1, _why: "mine" }], { colums: 2 }, { sistem: "D&D" }))
      .toEqual(["|sistem|unknown|system", "S|colums|unknown|columns", "S › Sword|treat|unknown|threat", "S › Sword|notes|unknown|text", "S › Sword|resource|unknown|cost", "S › Sword|zzz|unknown"]);
  });
  it("names what couldn't be understood, or is only for attacks", () => {
    expect(of([{ label: "Shot", kind: "attack", roll: "+5", damage: "lots", threat: "high", critDamage: "bug", pierce: "bug", cost: "1", test: true, hurts: false }, { label: "Jump", roll: "+3", effects: ["Prone"] }, { value: 3 }]))
      .toEqual(["S › Shot|damage|unread", "S › Shot|threat|unread", "S › Shot|critDamage|unread", "S › Shot|pierce|unread", "S › Shot|cost|unread", "S › Jump|effects|attack", "S › #3|label|unread"]);
  });
  it("looks into columns, parts, costs and steps", () => {
    expect(of([{ label: "Rope", cells: { Weight: 2, Wieght: 1 }, parts: [{ label: "a", vlaue: 1 }], cost: [{ resource: "Mana", vale: 1 }], action: { steps: [{ do: "atk", dice: "lots", hti: "+5" }, { do: "hit" }, { do: "say", label: "Hi" }] } }],
      { fields: [{ name: "Weight", type: "number" }] })).toEqual(["S › Rope|cost|unread", "S › Rope › parts|vlaue|unknown|value", "S › Rope › cost|vale|unknown|value", "S › Rope|Wieght|column|Weight",
      "S › Rope › action › steps #1|hti|unknown|hit", "S › Rope › action › steps #1|dice|unread", "S › Rope › action › steps #2|do|unread"]);
  });
  it("says nothing of one that isn't a sheet, nor of a zero, a formula or what's off", () => {
    expect(sheetWarnings("{}")).toEqual([]);
    expect(of([{ label: "Zero", value: 0, max: 0, check: false, parts: [] }, { label: "Sum", value: "=%Zero+1", roll: "+%Zero", threat: undefined }])).toEqual([]);
  });
});

describe("the example sheets", () => {
  const dir = new URL("../../../docs/examples/", import.meta.url), names = readdirSync(dir, { recursive: true }).map(String).filter(f => f.endsWith(".json"));
  it.each([["the sheets", (f: string) => !/monsters/.test(f)], ["the 2014 monsters", (f: string) => /2014-monsters/.test(f)], ["the 2024 monsters", (f: string) => /2024-monsters/.test(f)]] as const)("%s have nothing unread", (_, pick) => {
    const said = names.filter(pick).flatMap(f => sheetWarnings(readFileSync(new URL(f.replace(/\\/g, "/"), dir), "utf8")).map(w => `${f}: ${w.at} ${w.field} ${w.why}`));
    expect([...new Set(said)].slice(0, 12)).toEqual([]);
  }, 30000);
});
