// What a class, a race or a background gives, with the D&D 2014 example.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanActionRules, cleanCreation, cleanGrants, readSystemFile, type LibraryAction, type SheetValues } from "@criticaltable/shared";
import { parseSheetJson, liveSheet, type JsonSheet } from "../src/shared/sheet/json";
import { fromLibraryChange, libraryNamed, withEdits, type EditedEntry } from "../src/shared/sheet/jsonEdits";
import { begun, grantsChange, grantsOf, levelOf, nextOf, takeBack } from "../src/shared/sheet/grants";
import { nameKey } from "../src/shared/sheet/formula";
import { boxCount, kitOf, rolledChange } from "../src/shared/sheet/creation";
import { draftOf, grantsFrom, newLine } from "../src/shared/sheet/grantsDraft";

const text = readFileSync(new URL("../../../docs/examples/dnd5e-system.json", import.meta.url), "utf8");
const system = readSystemFile(text, "dnd5e-system.json")!, library = system.actions!.library as LibraryAction[];
const raw = JSON.parse(text), model = parseSheetJson(JSON.stringify(raw.models[0].sheet)) as JsonSheet;

/** A sheet being filled: picks from the system, then confirms what's ticked. */
const player = (start: Record<string, unknown> = {}) => {
  let values = { ...start } as SheetValues, n = 0;
  const sheet = () => withEdits(model, values, system.actions as never);
  const put = (c: Record<string, unknown>) => { values = Object.fromEntries(Object.entries({ ...values, ...c }).filter(([, v]) => v !== null)) as SheetValues; };
  const entry = (id: string) => sheet().sections.flatMap(s => s.entries).find(e => e.id === id)!;
  const by = (label: string) => sheet().sections.flatMap(s => s.entries).find(e => nameKey(e.label) === nameKey(label));
  const offer = (id: string, level?: number, made = true) => {
    const e = entry(id), g = libraryNamed(library, e.from!, "Feature")!.grants!, at = level ?? levelOf(sheet(), library, g, e);
    return { ...grantsOf(sheet(), library, g, e, at, made), g, at };
  };
  return {
    sheet, entry, by, offer, values: () => values,
    pick: (section: string, label: string) => {
      const c = fromLibraryChange(section, label), old = Object.keys(c)[0]!.slice(0, -4), id = `${section}/+a${n++}`;      // a steady order
      put(Object.fromEntries(Object.entries(c).map(([k, v]) => [k.replace(old, id), v])));
      return id;
    },
    put,
    /** `picks`: by the choice's title */
    take: (id: string, level?: number, picks: Record<string, string[]> = {}, made = true) => {
      const o = offer(id, level, made), chosen: Record<string, string[]> = {};
      for (const [title, list] of Object.entries(picks)) {
        const p = o.picks.find(x => x.pick.title === title || x.key === title)!;
        expect(p, title).toBeTruthy();
        for (const x of list) if (p.pick.does !== "word") expect(p.options.map(y => y.name), title).toContain(x);
        chosen[p.key] = list;
      }
      put(grantsChange(sheet(), library, o.g, entry(id), { rows: o.rows.filter(r => r.fresh), picks: o.picks }, o.at, chosen));
    },
    live: (label: string) => liveSheet(sheet(), []).sheet.sections.flatMap(s => s.entries).find(e => e.label === label)!,
  };
};

describe("what a class or a race gives", () => {
  it("names only what the system and its model sheet have", () => {
    const wrong: string[] = [], sections = new Set(model.sections.map(s => nameKey(s.title))), entries = new Map(model.sections.flatMap(s => s.entries).map(e => [nameKey(e.label), e]));
    const given = raw.actions.library.filter((x: any) => x.grants);
    expect(given).toHaveLength(38);
    const sorts = new Set(library.map(x => x.sort).filter(Boolean)), empty = withEdits(model, {}, system.actions as never);
    expect(cleanCreation(raw.actions.creation)).toEqual(raw.actions.creation);
    for (const c of raw.actions.creation) {
      if (c.sort && !sorts.has(c.sort)) wrong.push(`creation: ${c.sort}`);
      for (const n of c.to ?? []) if (!sections.has(nameKey(n))) wrong.push(`creation: ${n}`);
      for (const n of c.fill ?? []) if (!sections.has(nameKey(n)) && !entries.has(nameKey(n))) wrong.push(`creation: ${n}`);
    }
    for (const x of given) {
      expect(cleanGrants(x.grants)).toEqual(x.grants);
      expect(libraryNamed(library, x.label, "Feature")?.grants).toEqual(x.grants);
      for (const s of x.grants.steps) {
        for (const [title, labels] of Object.entries<string[]>(s.entries ?? {})) {
          if (!sections.has(nameKey(title))) wrong.push(`${x.label}: ${title}`);
          for (const l of labels) if (!libraryNamed(library, l, "Feature")) wrong.push(`${x.label}: ${l}`);
        }
        for (const n of [...Object.keys(s.set ?? {}), ...Object.keys(s.add ?? {})]) if (!entries.has(nameKey(n))) wrong.push(`${x.label}: ${n}`);
        for (const n of s.check ?? []) {
          const m = /^(.*) \((.*)\)$/.exec(n), e = entries.get(nameKey(m ? m[1]! : n));
          if (!e?.parts?.some(p => p.check && p.label === (m ? m[2] : "proficient"))) wrong.push(`${x.label}: ${n}`);
        }
        for (const p of s.pick ?? []) if (p.sort && !sorts.has(p.sort)) wrong.push(`${x.label}: ${p.sort}`);
      }
      const home = empty.sections.find(s => s.kind === "Feature")!, entry = { id: `${home.title}/+t`, label: x.label, from: x.label } as EditedEntry;
      const at20 = grantsOf({ ...empty, sections: empty.sections.map(s => (s === home ? { ...s, entries: [entry] } : s)) }, library, x.grants, entry, 20, true);
      for (const p of at20.picks) if (p.pick.does === "word" ? p.pick.from && p.options.length < 2 : p.options.length < Math.max(p.n, p.pick.sort ? 1 : 2)) wrong.push(`${x.label}: ${p.key} offers ${p.options.length}`);
    }
    expect(wrong).toEqual([]);
  });

  it("fills an empty sheet with a race and a class", () => {
    const p = player();
    p.take(p.pick("Racial traits", "Dwarf (race)"));
    const cls = p.pick("Class features", "Barbarian (class)");
    p.take(cls, 3);
    expect(p.by("Race")!.value).toBe("Dwarf");
    expect(p.by("Class")!.value).toBe("Barbarian");
    expect(Number(p.by("Speed")!.value)).toBe(25);
    expect(Number(p.by("Level")!.value)).toBe(3);
    expect(Number(p.by("Constitution")!.value)).toBe(10);          // what was typed stays; the race adds to it
    expect(Number(p.live("Constitution").value)).toBe(12);
    expect(Number(p.live("Hit Dice").max)).toBe(3);
    expect(p.by("Constitution save")!.parts!.find(x => x.check)!.on).toBe(true);
    for (const l of ["Rage", "Unarmored Defense (Barbarian)", "Reckless Attack", "Danger Sense", "Primal Path", "Stonecunning"]) expect(p.by(l), l).toBeTruthy();
    expect(p.by("Extra Attack")).toBeUndefined();
    expect(p.offer(cls).rows).toEqual([]);                         // nothing twice
    const up = p.offer(cls, 5);
    expect(up.rows.filter(r => r.what === "entry").map(r => r.text)).toEqual(["Ability Score Improvement", "Extra Attack", "Fast Movement"]);
    p.take(cls, 5);
    expect(Number(p.live("Hit Dice").max)).toBe(5);
    expect(Number(p.by("Level")!.value)).toBe(5);
  });

  it("ticks proficient, not half, in a skill", () => {
    const p = player();
    p.take(p.pick("Racial traits", "Elf (race)"));
    expect(p.by("Perception")!.parts!.filter(x => x.on).map(x => x.label)).toEqual(["proficient"]);
  });

  it("gives a second class only what multiclassing does", () => {
    const p = player();
    p.take(p.pick("Class features", "Fighter (class)"), 3);
    const wiz = p.pick("Class features", "Rogue (class)");
    expect(p.offer(wiz).at).toBe(1);
    p.take(wiz);
    expect(p.by("Class")!.value).toBe("Fighter, Rogue");
    expect(Number(p.by("Level")!.value)).toBe(4);
    expect(Number(p.live("Hit Dice").max)).toBe(4);
    expect(p.by("Dexterity save")!.parts!.find(x => x.check)!.on).toBeFalsy();
    expect(p.by("Tools")!.value).toBe("Thieves' tools");
  });

  it("keeps what the player typed, and the lines they added", () => {
    const p = player({ "Health and defense/Speed|value": "35" });
    const id = p.pick("Racial traits", "Half-Elf (race)");
    p.take(id);
    expect(String(p.by("Speed")!.value)).toBe("35");
    const lines = `${p.values()[`${id}|changes`]}\nDexterity +1`;
    p.values()[`${id}|changes`] = lines;
    expect(p.offer(id).rows).toEqual([]);
    expect(Number(p.live("Dexterity").value)).toBe(11);
  });

  it("offers a finished sheet only abilities, none ticked", () => {
    const p = player(), id = p.pick("Class features", "Barbarian (class)"), o = p.offer(id, 20, false);
    expect(o.rows.every(r => r.what === "entry" && !r.fresh)).toBe(true);
    expect(o.choose).toEqual([]);
    const c = grantsChange(p.sheet(), library, o.g, p.entry(id) as EditedEntry, o, 20), champion = Object.keys(c).find(k => c[k] === "Primal Champion" && k.endsWith("|from"))!;
    expect(c[champion.replace("|from", "|on")]).toBe(libraryNamed(library, "Primal Champion", "Feature")!.passive?.changes ? false : undefined);
  });

  it("puts what's chosen where it goes, and takes back what isn't any more", () => {
    const p = player(), race = p.pick("Racial traits", "Half-Elf (race)");
    p.take(race, undefined, { "+1 to two scores": ["Strength +1", "Wisdom +1"], Skills: ["Stealth", "Insight"], Language: ["Orc"] });
    const on = (l: string) => p.by(l)!.parts!.filter(x => x.on).map(x => x.label);
    expect(["Strength", "Wisdom", "Dexterity", "Charisma"].map(l => Number(p.live(l).value))).toEqual([11, 11, 10, 12]);
    expect(on("Stealth")).toEqual(["proficient"]);
    expect(p.by("Languages")!.value).toMatch(/, Orc$/);
    p.take(race, undefined, { "+1 to two scores": ["Dexterity +1", "Wisdom +1"], Skills: ["Insight", "Arcana"] });
    expect(["Strength", "Wisdom", "Dexterity", "Charisma"].map(l => Number(p.live(l).value))).toEqual([10, 11, 11, 12]);
    expect([on("Stealth"), on("Insight"), on("Arcana")]).toEqual([[], ["proficient"], ["proficient"]]);
  });

  it("goes on with what was picked inside a class, at the class's level", () => {
    const p = player(), cls = p.pick("Class features", "Fighter (class)");
    p.take(cls, 6, { "Fighting Style": ["Fighting Style: Defense"], "Martial Archetype": ["Champion"], "4|Ability Score Improvement": ["Strength +1", "Strength +1"], "6|Ability Score Improvement": ["Dexterity +1", "Strength +1"] });
    expect(Number(p.live("Strength").value)).toBe(13);
    const champion = p.by("Champion")!;
    expect(nextOf(p.sheet(), library, cls, [champion.id]).map(e => e.label)).toEqual(["Champion"]);
    p.take(champion.id);
    expect(p.offer(champion.id).at).toBe(6);
    expect(p.by("Improved Critical")).toBeTruthy();
    p.take(cls, 10);
    expect(nextOf(p.sheet(), library, cls, []).map(e => e.label)).toEqual(["Champion"]);
    expect(p.offer(champion.id).picks[0]!.options.map(o => o.name)).not.toContain("Fighting Style: Defense");
  });

  it("puts each spell in its level's section, with the slots and the ability", () => {
    const p = player(), cls = p.pick("Class features", "Wizard (class)");
    p.take(cls, 1, { Cantrips: ["Fire Bolt", "Light", "Mage Hand"], Spellbook: ["Magic Missile", "Shield"] });
    p.take(cls, 3, { "3|Spellbook": ["Misty Step", "Sleep"] });
    const of = (t: string) => p.sheet().sections.find(s => s.title === t)!.entries.map(e => e.label).sort();
    expect([of("Cantrips"), of("Level 1"), of("Level 2")]).toEqual([["Fire Bolt", "Light", "Mage Hand"], ["Magic Missile", "Shield", "Sleep"], ["Misty Step"]]);
    expect([1, 2, 3].map(n => Number(p.live(`Slot ${n}`).max))).toEqual([4, 2, 0]);
    p.put({ [`${p.by("Intelligence")!.id}|value`]: "16" });
    expect(Number(p.live("Spellcasting").value)).toBe(3);
    p.take(cls, 3, { "3|Spellbook": ["Sleep"] });
    expect(of("Level 2")).toEqual([]);
  });

  it("takes a race back with all it brought, but not what another gives", () => {
    const p = player(), blank = JSON.stringify(p.sheet().sections.map(s => s.entries.length));
    expect(begun(p.sheet(), library, raw.actions.creation)).toBe(false);
    const race = p.pick("Racial traits", "Dwarf (race)");
    p.take(race, undefined, { Subrace: ["Hill Dwarf (race)"], Tools: ["Mason's tools"] });
    expect(begun(p.sheet(), library, raw.actions.creation)).toBe(true);
    p.take(p.by("Hill Dwarf (race)")!.id);
    expect(p.by("Dwarven Toughness")).toBeTruthy();
    p.put(takeBack(p.sheet(), library, race));
    expect(JSON.stringify(p.sheet().sections.map(s => s.entries.length))).toBe(blank);
    expect([p.by("Race")!.value || "", p.by("Tools")!.value || "", Number(p.live("Constitution").value), Number(p.by("Speed")!.value)]).toEqual(["", "", 10, 0]);

    const cls = p.pick("Class features", "Wizard (class)");
    p.take(cls, 2, { Cantrips: ["Light"] });
    p.put(takeBack(p.sheet(), library, cls));
    expect(JSON.stringify(p.sheet().sections.map(s => s.entries.length))).toBe(blank);
    expect([Number(p.by("Level")!.value), Number(p.live("Slot 1").max), Number(p.live("Spellcasting").value)]).toEqual([1, 0, 0]);
  });

  it("starts at the sheet's level, by the system's own word for it", () => {
    const g = cleanGrants({ per: "Nível", steps: [{ level: 2, entries: { Poderes: ["X"] } }] })!, lib = [{ label: "Guerreiro", action: {}, grants: g }, { label: "Trilha", action: {}, grants: cleanGrants({ steps: [{ level: 2, entries: { Poderes: ["X"] } }] })! }] as LibraryAction[];
    const e = (label: string) => ({ id: `P/${label}`, label, from: label }) as EditedEntry, s = { title: "t", sections: [{ title: "P", entries: [{ id: "P/Nível", label: "Nível", value: 7 }, e("Trilha")] }] } as never;
    expect(levelOf(s, lib, lib[1]!.grants!, e("Trilha"))).toBe(7);
  });

  it("goes through the workshop's editor as it was, without what's half filled in", () => {
    for (const x of library.filter(y => y.grants)) expect(grantsFrom(draftOf(x.grants)), x.label).toEqual(x.grants);
    expect(grantsFrom({ per: "", steps: [{ level: "", first: "", lines: [newLine("pick"), newLine("set"), { ...newLine("add"), name: "Tools" }] }] })).toBeUndefined();
  });

  it("gives a file made elsewhere as one is here what the system does", () => {
    const file = JSON.parse(JSON.stringify(raw.models[0].sheet)), of = (t: string) => file.sections.find((x: any) => x.title === t).entries;
    file.made = true;
    of("Racial traits").push({ label: "Half-Elf (race)", from: "Half-Elf (race)", picks: { "1|+1 to two scores": ["Strength +1", "Wisdom +1"] } });
    of("Class features").push({ label: "Barbarian (class)", from: "Barbarian (class)", value: 3 });
    const read = (json: any, values: SheetValues = {}) => {
      const now = withEdits(parseSheetJson(JSON.stringify(json)), values, system.actions as never), live = liveSheet(now, []).sheet.sections.flatMap(s => s.entries);
      return { all: now.sections.flatMap(s => s.entries), num: (l: string) => Number(live.find(e => e.label === l)!.value) };
    };
    const got = read(file), rage = got.all.find(e => e.label === "Rage")!;
    expect(["Strength", "Dexterity", "Wisdom", "Charisma"].map(got.num)).toEqual([11, 10, 11, 12]);
    expect(got.all.some(e => e.label === "Danger Sense") && !got.all.some(e => e.label === "Extra Attack")).toBe(true);
    expect(read(file).all.map(e => e.id)).toEqual(got.all.map(e => e.id));            // the same keys each time: changes hang on them
    expect(read(file, { [`${rage.id}|label`]: "Fury" }).all.find(e => e.id === rage.id)!.label).toBe("Fury");
    expect(read({ ...file, made: undefined }).all.some(e => e.label === "Rage")).toBe(false);      // a finished sheet has its own
  });
});

describe("the character guide's count and starting equipment", () => {
  // a small system of its own: a class with fixed skills and some to choose, an origin whose two benefits are skills or powers
  const skill = (label: string) => ({ label, parts: [{ label: "trained", value: 2, check: true, on: false }] });
  const small = {
    kinds: [{ name: "Feature", fields: [{ name: "Type", type: "text" }] }, { name: "Armor", fields: [{ name: "Defense", type: "number" }] }],
    library: [
      { label: "Rogue", sort: "Class", action: { kind: "Feature" }, grants: { per: "Level", steps: [{ first: true, add: { Proficiencies: "light armor, shields" }, check: ["Stealth (trained)", "Reflex (trained)"],
        pick: [{ title: "Class skills", n: 3, does: "box", from: ["Skills"], to: "trained" }] }, { level: 2, pick: [{ title: "One more", does: "box", from: ["Skills"], to: "trained" }] }] } },
      { label: "Healer", sort: "Origin", action: { kind: "Feature" }, grants: { steps: [{ pick: [
        { title: "Skills", n: 2, does: "box", from: ["Skills"], to: "trained", shared: true }, { title: "Powers", n: 2, from: ["Medic", "Calm"], shared: true }] }] } },
      ...["Medic", "Calm"].map(label => ({ label, action: { kind: "Feature" } })),
      { label: "Leather", action: { kind: "Armor", fields: { Defense: 2 } } },
    ],
    creation: [{ title: "Skills", fill: ["Skills"], count: { box: "trained", extra: "%Intelligence" } },
      { title: "Gear", kit: [{ title: "Armor", to: "Armor", from: ["Leather"], when: ["Light Armor"] }, { title: "Plate", to: "Armor", from: ["Leather"], when: ["heavy armor"] },
        { title: "Not a rogue", to: "Armor", from: ["Leather"], all: true, unless: ["Rogue"] }, { title: "Gold", to: "Gold (Amount)", roll: "4d6" }] }],
  };
  const rules = cleanActionRules(small), blank = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [
    { title: "Main", entries: [{ label: "Level" }, { label: "Intelligence", value: 2 }, { label: "Proficiencies" }] },
    { title: "Skills", entries: ["Stealth", "Reflex", "Arcana", "Nature"].map(skill) },
    { title: "Features", kind: "Feature", addable: true, entries: [] }, { title: "Armor", kind: "Armor", addable: true, entries: [] },
    { title: "Money", fields: [{ name: "Amount", type: "number" }], entries: [{ label: "Gold" }] },
  ] }));
  const at = (values: SheetValues) => withEdits(blank, values, rules as never), skills = (s: ReturnType<typeof at>) => s.sections[1]!.entries;
  const has = (label: string, n: number, more = {}) => ({ [`Features/+a${n}|new`]: "", [`Features/+a${n}|from`]: label, [`Features/+a${n}|label`]: label, ...more });
  const count = (values: SheetValues) => { const s = at(values); return boxCount(s, rules.library, rules.creation![0]!.count!, skills(s)); };

  it("is kept as written, but for a part that gives nothing", () => {
    expect(cleanCreation(small.creation)).toEqual(small.creation);
    expect(cleanCreation([{ title: "Gear", kit: [{ title: "Nothing", to: "Armor" }, { title: "Nowhere", from: ["Leather"] }, { title: "Not dice", to: "Gold", roll: "lots" }] }])).toEqual([]);
    const g = rules.library[1]!.grants!;
    expect(grantsFrom(draftOf(g))).toEqual(g);
  });
  it("counts what the class and the origin give, and the formula", () => {
    expect(count({})).toEqual({ done: 0, n: 2, from: [{ n: 2 }] });
    expect(count({ ...has("Rogue", 0), "Skills/Stealth|p0on": true })).toEqual({ done: 1, n: 7, from: [{ label: "Rogue", n: 5 }, { n: 2 }] });
    expect(count({ ...has("Rogue", 0), "Features/+a0|value": "2" }).n).toBe(8);
    expect(count({ "Main/Intelligence|value": "-1" }).n).toBe(0);
  });
  it("a benefit taken as a power leaves one skill less", () => {
    expect(count(has("Healer", 0)).n).toBe(4);
    expect(count(has("Healer", 0, { "Features/+a0|picks": JSON.stringify({ "1|Powers": ["Medic"] }) })).n).toBe(3);
  });
  it("offers the equipment by the words on the sheet", () => {
    const titles = (v: SheetValues) => kitOf(at(v), rules.creation![1]!.kit!).map(p => p.title);
    expect(titles({})).toEqual(["Not a rogue", "Gold"]);
    expect(titles({ ...has("Rogue", 0), "Main/Proficiencies|value": "light armor, shields" })).toEqual(["Armor", "Gold"]);
  });
  it("adds the rolled money, a second roll in the first's place", () => {
    const key = "Money/Gold|c:Amount";
    expect(rolledChange(at({ [key]: "50" }), "Gold (Amount)", 14)).toEqual({ [key]: "64" });
    expect(rolledChange(at({ [key]: "64" }), "Gold (Amount)", 10, 14)).toEqual({ [key]: "60" });
    expect(rolledChange(at({}), "Silver", 3)).toBeNull();
  });
});
