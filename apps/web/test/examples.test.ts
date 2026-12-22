// The example files in docs/examples load whole: nothing they write is dropped by the app's own cleaning, and what they name exists.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readSystemFile } from "@criticaltable/shared";
import { actionsInJson } from "../src/shared/sheet/actionLibrary";
import { parseSheetJson } from "../src/shared/sheet/json";

const at = (name: string) => readFileSync(new URL(`../../../docs/examples/${name}`, import.meta.url), "utf8");
const PARTS: Record<string, string> = { moves: "move", actions: "action", reactions: "reaction" };

describe("docs/examples/dnd5e-system.json", () => {
  const raw = JSON.parse(at("dnd5e-system.json")), read = readSystemFile(at("dnd5e-system.json"), "dnd5e-system.json")!;
  const names = new Set<string>(raw.effects.map((e: { name: string }) => e.name));

  it("keeps every effect as it's written", () => {
    const said = raw.effects.map((e: any) => (e.turn ? { ...e, turn: e.turn.map((t: any) => ({ ...t, part: PARTS[t.part] ?? t.part })) } : e));
    expect(read.effects).toEqual(said);
  });
  it("keeps every action and passive of its library", () => {
    const web = actionsInJson(at("dnd5e-system.json"));
    expect(read.actions!.library!.map(x => x.label)).toEqual(raw.actions.library.map((x: any) => x.label));
    for (const x of raw.actions.library) {
      expect(web.find(w => w.label === x.label)?.passive, x.label).toEqual(x.passive);
      expect(read.actions!.library!.find(w => w.label === x.label)?.passive, x.label).toEqual(x.passive);
    }
  });
  it("names only effects and degrees it has", () => {
    const degrees = new Set(read.targets.degrees.map(d => d.name));
    for (const e of raw.effects) for (const n of e.includes ?? []) expect(names, `${e.name} includes ${n}`).toContain(n);
    for (const x of raw.actions.library) {
      if (x.action?.fields?.Effect) expect(names, x.label).toContain(x.action.fields.Effect);
      for (const d of x.action?.degrees ?? []) { expect(names, x.label).toContain(d.effect); expect(degrees, x.label).toContain(d.degree); }
    }
  });
});

it("the example sheets are read", () => {
  for (const f of readdirSync(new URL("../../../docs/examples/", import.meta.url)).filter(f => /\.json$/.test(f))) {
    const raw = JSON.parse(at(f));
    if (raw.format === "criticaltable-sheet") expect(parseSheetJson(at(f))?.sections.length, f).toBe(raw.sections.length);
  }
});
