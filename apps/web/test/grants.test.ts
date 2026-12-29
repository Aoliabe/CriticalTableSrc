// What a class, a race or a background gives, with the D&D 2014 example.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanGrants, readSystemFile, type LibraryAction, type SheetValues } from "@criticaltable/shared";
import { parseSheetJson, liveSheet, type JsonSheet } from "../src/shared/sheet/json";
import { fromLibraryChange, libraryNamed, withEdits, type EditedEntry } from "../src/shared/sheet/jsonEdits";
import { grantsChange, grantsOf, levelOf } from "../src/shared/sheet/grants";
import { nameKey } from "../src/shared/sheet/formula";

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
    take: (id: string, level?: number, made = true) => { const o = offer(id, level, made); put(grantsChange(o.g, entry(id), o.rows.filter(r => r.fresh), o.at)); },
    live: (label: string) => liveSheet(sheet(), []).sheet.sections.flatMap(s => s.entries).find(e => e.label === label)!,
  };
};

describe("what a class or a race gives", () => {
  it("names only what the system and its model sheet have", () => {
    const wrong: string[] = [], sections = new Set(model.sections.map(s => nameKey(s.title))), entries = new Map(model.sections.flatMap(s => s.entries).map(e => [nameKey(e.label), e]));
    const given = raw.actions.library.filter((x: any) => x.grants);
    expect(given).toHaveLength(38);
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
      }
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
    const c = grantsChange(o.g, p.entry(id) as EditedEntry, o.rows, 20), champion = Object.keys(c).find(k => c[k] === "Primal Champion" && k.endsWith("|from"))!;
    expect(c[champion.replace("|from", "|on")]).toBe(libraryNamed(library, "Primal Champion", "Feature")!.passive?.changes ? false : undefined);
  });
});
