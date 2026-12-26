// The example files in docs/examples load whole: nothing they write is dropped by the app's own cleaning, and what they name exists.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gameLists, missingRolls, readSystemFile, withGame } from "@criticaltable/shared";
import { stepAim, actionNumbers, withOptions } from "../src/shared/sheet/action";
import { actionsInJson } from "../src/shared/sheet/actionLibrary";
import { liveSheet, parseSheetJson, reworkAction, type JsonSheet } from "../src/shared/sheet/json";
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
    for (const e of raw.effects) for (const n of e.includes ?? []) if (!n.includes("%")) expect(names, `${e.name} includes ${n}`).toContain(n);
    for (const x of raw.actions.library) {
      const cures = x.action?.steps?.some((t: any) => t.remove === "%Effect");      // a cure names what it ends: effects or tags
      for (const f of [x.action?.fields, ...(x.action?.options ?? []).map((o: any) => o.fields)]) if (f?.Effect && !cures) expect(names, x.label).toContain(f.Effect);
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
  it("every piece of equipment and magic item works on the sheet", () => {
    const raw = JSON.parse(at("dnd5e-system.json")).actions.library.filter((x: any) => ["Weapon", "Armor", "Item", "Magic bonus"].includes(x.action?.kind));
    const lists = (k: string) => rules.kinds.find(x => x.name === k)!.fields.filter(f => rules.lists.some(l => l.name === f.list)).map(f => [f.name, new Set(rules.lists.find(l => l.name === f.list)!.options.map(o => o.name))] as const);
    expect(raw.length).toBeGreaterThan(600);
    // no label twice: a dropped entry, and a bonus on a weapon, are found by it
    expect(new Set(system.actions!.library!.map(x => x.label)).size).toBe(system.actions!.library!.length);
    const wear = (n: string, title: string, edit = (_: any) => {}) => read(at("dnd5e-fighter.json"), o => {
      const sec = o.sections.find((s: any) => s.title === title);
      if (title === "Armor") sec.entries = [];
      sec.entries.push({ label: n, from: n, check: true, on: true });
      edit(o);
    });
    // fifty at a time, each kind where it goes, on the wizard, who has the spell numbers some change
    const where: Record<string, string> = { Weapon: "Weapons", Armor: "Armor", Item: "Equipment" }, worn = new Map<string, any>();
    for (const [kind, title] of Object.entries(where)) {
      const all = raw.filter((x: any) => x.action.kind === kind).map((x: any) => ({ label: x.label, from: x.label, check: true, on: true }));
      for (let i = 0; i < all.length; i += 50) {
        const s = read(at("dnd5e-wizard.json"), o => { o.sections.find((s: any) => s.title === title).entries = all.slice(i, i + 50); });
        for (const e of liveSheet(s, []).sheet.sections.find(x => x.title === title)!.entries) worn.set(e.label, e);
      }
    }
    for (const x of raw) {
      const f = x.action.fields;
      for (const [n, all] of lists(x.action.kind)) for (const v of f[n] === undefined ? [] : [f[n]].flat()) for (const w of n === "Fits" ? v.split(", ") : [v]) expect(all, `${x.label}: ${n}`).toContain(w);
      if (x.action.kind === "Magic bonus") continue;
      const e = worn.get(x.label);
      expect([x.label, e.changeWrong]).toEqual([x.label, undefined]);
      const steps = e.action?.steps ?? [], said = `${x.label}: ${JSON.stringify(steps)}`;
      if (["Damage", "Healing", "Effect"].some(n => f[n])) expect(steps.length, said).toBeGreaterThan(0);
      for (const t of steps) {
        if (x.action.kind === "Weapon" && t.do === "atk") expect(t.hit, said).toMatch(/^[+-]\d+$/);
        expect([t.dice, t.hit, t.extra, t.label, t.effect].join(" "), said).not.toMatch(/NaN|%|\?/);
      }
      if (f.DC && f.Save) expect(e.action.resist, x.label).toMatchObject({ n: +f.DC });
    }
    // the fighter: STR 16, DEX 12, level 3, chain mail and shield
    const step = (s: JsonSheet, n: string) => get(s, n, "Weapons").action!.steps[0]!;
    expect(step(wear("Rapier", "Weapons"), "Rapier")).toMatchObject({ hit: "+5", dice: "1d8+3" });
    const nimble = wear("Rapier", "Weapons", o => { o.sections.find((s: any) => s.title === "Ability scores").entries.find((e: any) => /^Dex/i.test(e.label)).value = 18; });
    expect(step(nimble, "Rapier")).toMatchObject({ hit: "+6", dice: "1d8+4" });
    const mods = (n: string) => read(at("dnd5e-fighter.json"), o => { o.sections.find((x: any) => x.title === "Weapons").entries[0].mods = [n]; });
    expect(step(mods("Flame Tongue (ablaze)"), "Longsword")).toMatchObject({ dice: "1d8+2d6+3", notes: ["fire"] });
    expect(step(mods("Holy Avenger"), "Longsword")).toMatchObject({ hit: "+8" });
    expect(get(mods("Berserker Axe"), "HP").max).toBe(get(fighter, "HP").max! + 3);
    expect(get(wear("Belt of Fire Giant Strength", "Equipment"), "STR").value).toBe(7);
    expect(get(wear("Ring of Protection", "Equipment"), "AC").value).toBe(19);
    expect(get(wear("Staff of Power", "Weapons"), "AC").value).toBe(20);
    expect(get(wear("Dwarven Plate", "Armor"), "AC").value).toBe(20);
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
  it("every spell of the SRD casts, as it is and with each of its options", () => {
    const spells = system.actions!.library!.filter(x => x.action?.kind === "Spell"), field = (n: string) => rules.kinds.find(k => k.name === "Spell")!.fields.find(f => f.name === n)!;
    const listed = (n: string) => new Set(rules.lists.find(l => l.name === field(n).list)!.options.map(o => o.name));
    const lists = ["Casting time", "Range", "School", "Slot", "Save"].map(n => [n, listed(n)] as const);
    expect(spells).toHaveLength(319);
    const raw = JSON.parse(at("dnd5e-system.json")).actions.library.filter((x: any) => x.action?.kind === "Spell");
    // a section holds so many: a book for each fifty
    const entries = raw.map(({ label, action: { kind: _, fields: cells, ...action } }: any) => ({ label, cells, action }));
    const books = Array.from({ length: Math.ceil(raw.length / 50) }, (_, i) => read(at("dnd5e-wizard.json"), o => {
      o.sections.push({ ...o.sections.find((s: any) => s.title === "Level 1"), title: "Every spell", entries: entries.slice(i * 50, i * 50 + 50) });
    }));
    const bookOf = (n: string) => books[Math.floor(raw.findIndex((x: any) => x.label === n) / 50)]!;
    const spell = (n: string) => get(bookOf(n), n, "Every spell");
    const castWith = (n: string, times: number[]) => { const e = spell(n); return withOptions(e.action!, times, { rules, rework: x => reworkAction(bookOf(n), [], e, x) }).action; };
    for (const x of raw) {
      const f = x.action.fields, a = spell(x.label).action!;
      for (const [n, all] of lists) if (f[n] !== undefined) expect(all, `${x.label}: ${n}`).toContain(f[n]);
      expect(/^Concentration/.test(f.Duration) ? "Concentration" : undefined, x.label).toBe(x.action.hold);
      expect((a.cost ?? []).map(c => c.of), x.label).toEqual(f.Level ? [`Slot ${f.Level}`] : []);
      expect(a.steps.length, x.label).toBeGreaterThanOrEqual(["Damage", "Hit damage", "Attack", "Healing", "Effect"].some(n => f[n]) ? 1 : 0);
      const options = a.options ?? [];
      for (const i of [-1, ...options.keys()]) {
        const cast = castWith(x.label, options.map((o, k) => (k === i ? o.max ?? 1 : 0))), said = `${x.label} (${options[i]?.name ?? "as it is"}): ${JSON.stringify(cast.steps)}`;
        for (const t of cast.steps) {
          if (t.formula) expect(t.dice, said).toMatch(/\d/);
          if (t.hitFormula) expect(t.hit, said).toMatch(/^[+-]\d+$/);
          expect([t.dice, t.hit, t.extra, t.label, t.effect, t.remove].join(" "), said).not.toMatch(/NaN|%/);
        }
        if (options[i]?.name === "Higher slot") expect(cast.fields!.Slot, x.label).toBe("Slot 9");
      }
    }
    const up = (n: string, k: number) => castWith(n, [k]);
    // by the slot spent: half of it, or 5 more for each
    expect(up("Spiritual Weapon", 0).steps[0]).toMatchObject({ hit: "+5", dice: "1d8+3", type: "force" });
    expect(up("Spiritual Weapon", 2).steps[0]!.dice).toBe("2d8+3");
    expect(up("Flame Blade", 2).steps[0]!.dice).toBe("4d6");
    expect([up("Aid", 0), up("Aid", 1)].map(a => actionNumbers(a).Slot)).toEqual([2, 3]);
    expect(up("Magic Weapon", 1).steps[0]).toMatchObject({ do: "effect", label: "Magic Weapon +2" });
    expect(up("Lesser Restoration", 1).steps[0]).toMatchObject({ do: "effect", remove: "Blinded, Blindness" });
    expect(up("Sunburst", 0)).toMatchObject({ steps: [{ dice: "12d6", effect: "Blindness" }], resist: { save: "Constitution save", onSuccess: "half", n: 13 } });
    expect(spell("Scrying").action).toMatchObject({ steps: [], resist: { save: "Wisdom save", n: 13 } });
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
