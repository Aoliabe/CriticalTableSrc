// The example files in docs/examples load whole: nothing they write is dropped by the app's own cleaning, and what they name exists.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gameLists, missingRolls, readSystemFile, withGame } from "@criticaltable/shared";
import { stepAim, withOptions } from "../src/shared/sheet/action";
import { actionsInJson } from "../src/shared/sheet/actionLibrary";
import { liveSheet, parseSheetJson, type JsonSheet } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";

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
  it("keeps its damage rules, lists, kinds and resources", () => {
    expect(read.targets.rules).toHaveLength(raw.targets.rules.length);
    for (const r of read.targets.rules) expect(names).toContain(r.name);
    expect(read.resources.map(r => r.name)).toEqual(raw.resources.map((r: any) => r.name));
    expect(read.actions!.lists.map(l => [l.name, l.options.length])).toEqual(raw.actions.lists.map((l: any) => [l.name, l.options.length]));
    expect(read.actions!.kinds.map(k => [k.name, k.fields, k.steps?.length ?? 0])).toEqual(raw.actions.kinds.map((k: any) => [k.name, k.fields, k.steps?.length ?? 0]));
    expect(read.actions!.sizes).toBe("Size");
    for (const x of raw.actions.library) expect(read.actions!.library!.find(w => w.label === x.label)?.text, x.label).toEqual(x.text);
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

describe("the D&D 5e example sheets with their system", () => {
  const system = readSystemFile(at("dnd5e-system.json"), "dnd5e-system.json")!;
  const rules = withGame(system.actions!, gameLists(system.targets, system.resources, system.effects));
  const read = (raw: string, edit = (_: any) => {}) => { const o = JSON.parse(raw); edit(o); return withEdits(parseSheetJson(JSON.stringify(o)), {}, rules); };
  const live = (s: JsonSheet) => liveSheet(s, []).sheet.sections.flatMap(x => x.entries);
  const get = (s: JsonSheet, label: string, title?: string) => liveSheet(s, []).sheet.sections.filter(x => !title || x.title === title).flatMap(x => x.entries).find(e => e.label === label)!;
  const fighter = read(at("dnd5e-fighter.json")), wizard = read(at("dnd5e-wizard.json")), goblin = read(at("dnd5e-goblin.json")), dragon = read(at("dnd5e-adult-red-dragon.json"));

  it("gear is in the library, armor changes the AC, and everything is weighed", () => {
    const names = new Set(system.actions!.library!.map(x => x.label)), sec = (s: JsonSheet, t: string) => s.sections.find(x => x.title === t)!;
    for (const s of [fighter, wizard]) for (const t of ["Equipment", "Armor", "Weapons"]) for (const e of sec(s, t).entries) expect(names).toContain(e.label);
    expect([fighter, wizard, goblin, dragon].map(s => get(s, "AC").value)).toEqual([18, 12, 15, 19]);
    const bare = read(at("dnd5e-fighter.json"), o => { for (const e of o.sections.find((x: any) => x.title === "Armor").entries) e.on = false; });
    expect(get(bare, "AC").value).toBe(12);
    expect([get(fighter, "Weight carried").value, get(fighter, "Carrying capacity").value, get(wizard, "Weight carried").value]).toEqual([87, 240, 26.7]);
  });
  it("magic bonuses go on weapons and armor", () => {
    const magic = read(at("dnd5e-fighter.json"), o => {
      o.sections.find((x: any) => x.title === "Armor").entries[0].mods = ["+1 armor"];
      o.sections.find((x: any) => x.title === "Weapons").entries[0].mods = ["+2 weapon"];
    });
    expect(get(magic, "AC").value).toBe(19);
    expect(get(magic, "Longsword").action!.steps[0]).toMatchObject({ hit: "+7" });
  });
  it("no formula, change or name is wrong, on the sheets and on the models", () => {
    const models = system.models.map(m => read(JSON.stringify(m.sheet)));
    expect(models).toHaveLength(2);
    for (const s of [fighter, wizard, goblin, dragon, ...models]) for (const e of live(s)) {
      expect([e.label, (e as any).changeWrong]).toEqual([e.label, undefined]);
      expect(`${e.label}: ${e.value} ${JSON.stringify(e.action?.steps ?? "")}`).not.toMatch(/\?|NaN/);
    }
  });
  it("a higher slot moves the cost and adds the dice; a cantrip has none and grows with the level", () => {
    const hands = get(wizard, "Burning Hands"), cast = withOptions(hands.action!, [2], { rules });
    expect(hands.action!.cost).toMatchObject([{ of: "Slot 1", value: 1 }]);
    expect(cast.action.fields!.Slot).toBe("Slot 3");
    expect(cast.action.steps[0]!.boost).toBe("+1d6+1d6");
    expect(hands.action!.resist).toMatchObject({ save: "Dexterity save", n: 13, onSuccess: "half" });
    expect(get(wizard, "Fire Bolt").action!.cost ?? []).toEqual([]);
    const five = read(at("dnd5e-wizard.json"), o => { o.sections[0].entries.find((e: any) => e.label === "Level").value = 5; });
    expect(get(five, "Cantrip dice").value).toBe(2);
  });
  it("the dragon's bite does two types, and its legendary actions cost what they say", () => {
    const bite = get(dragon, "Bite").action!;
    expect(bite.steps[0]).toMatchObject({ do: "atk", hit: "+14", dice: "2d10+8", type: "piercing", extra: "2d6", extraType: "fire" });
    expect(stepAim(bite.steps[0]!, bite)).toMatchObject({ extraType: "fire" });
    expect(bite.cost ?? []).toEqual([]);
    expect(get(dragon, "Fire Breath (Recharge 5-6)").action!.resist).toMatchObject({ save: "Dexterity save", n: 21, onSuccess: "half" });
    expect(get(dragon, "Wing Attack (Costs 2 Actions)").action!.cost).toMatchObject([{ resource: "Legendary actions", value: 2 }]);
    expect(get(dragon, "Detect").action!.cost).toMatchObject([{ value: 1 }]);
    expect(get(dragon, "Legendary Resistance (3/Day)").action!.cost).toMatchObject([{ resource: "Legendary Resistance", value: 1 }]);
  });
  it("the fighter's own numbers stand, and what a sheet says is read whole", () => {
    expect(get(fighter, "Longsword").action!.fields!.Crit).toBe(19);
    expect(get(fighter, "Short rest: spend a Hit Die").action!.steps[0]).toMatchObject({ do: "heal", dice: "1d10+2" });
    expect(get(dragon, "Frightful Presence").action!.fields!.Duration).toBe("1 minute");
    for (const f of ["fighter", "wizard", "goblin", "adult-red-dragon"]) {
      const raw = JSON.parse(at(`dnd5e-${f}.json`)), s = read(at(`dnd5e-${f}.json`));
      for (const [i, x] of raw.sections.entries()) for (const [j, e] of x.entries.entries()) {
        const got = s.sections[i]!.entries[j]!;
        expect([f, got.label, got.text]).toEqual([f, e.label, e.text]);
      }
    }
  });
  it("skills and saves a stat block leaves out come from its scores", () => {
    const missing = new Map(missingRolls(rules).map(m => [m.name, m.formula]));
    expect(missing.size).toBeGreaterThan(24);
    expect(missing.get("Strength save")).toMatch(/Strength/);
    expect(missing.get("Stealth")).toMatch(/Dexterity/);
  });
});
