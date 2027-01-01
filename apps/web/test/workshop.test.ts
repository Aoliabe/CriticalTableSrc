// The sheet workshop's draft: what it writes is a sheet the tables read, and a sheet read back keeps its formulas.
import { describe, expect, it } from "vitest";
import { jsonRollables, parseSheetJson } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { fromSheet, ofKind, newEffect, newField, newSection, renamedTab, retype, sectionBlock, startEntry, tabNames, toRaw, withTabOrder, type Draft } from "../src/workshopSrc/draft";

const words = { title: "", attributes: ["Strength", "Dexterity"], resources: ["HP"], attack: "Sword", skills: ["Stealth"], training: "Trained", other: "Other" };
const draft = (): Draft => ({
  name: "Hero", system: "Mine", notes: "",
  sections: [
    sectionBlock("attributes", { ...words, title: "Attributes" }),
    sectionBlock("resources", { ...words, title: "Resources" }),
    sectionBlock("attacks", { ...words, title: "Attacks" }),
    sectionBlock("skills", { ...words, title: "Skills" }),
  ],
});

describe("sheet workshop draft", () => {
  it("writes a sheet the tables read, its blocks worked out", () => {
    const d = draft();
    d.sections[0]!.entries[1]!.roll = "+3";
    d.sections[1]!.entries[0]!.max = "=10+%Dexterity";
    const sheet = parseSheetJson(JSON.stringify(toRaw(d)));
    expect(sheet.name).toBe("Hero");
    const [attrs, res, attacks, skills] = sheet.sections;
    expect(attrs!.columns).toBe(3);
    expect(attrs!.entries[1]).toMatchObject({ label: "Dexterity", roll: "+3" });
    expect(withEdits(sheet, {}).sections[1]!.entries[0]).toMatchObject({ label: "HP", value: 10, max: 13 });
    expect(attacks!.entries[0]).toMatchObject({ label: "Sword", kind: "attack", damage: "1d6", threat: 20, times: 2 });
    expect(skills!.entries[0]!.parts).toHaveLength(3);
  });

  it("reads a sheet back with its formulas, and the same kinds", () => {
    const d = draft();
    d.sections[1]!.entries[0]!.max = "=10+%Strength";
    const back = fromSheet(parseSheetJson(JSON.stringify(toRaw(d))));
    expect(back.sections[1]!.entries[0]).toMatchObject({ type: "resource", max: "=10+%Strength" });
    expect(back.sections.map(s => s.entries.map(e => e.type))).toEqual(d.sections.map(s => s.entries.map(e => e.type)));
    expect(toRaw(back)).toEqual(toRaw(d));
  });

  it("leaves out what another kind doesn't ask for, unnamed entries and empty sections", () => {
    const e = retype(startEntry("attack", "Bow"), "text");
    expect([e.roll, e.damage, e.threat]).toEqual(["", "", ""]);
    const d: Draft = { name: "X", system: "", notes: "", sections: [{ key: "s", title: "", columns: 2, fields: [], entries: [e, startEntry("number")] }] };
    expect((toRaw(d).sections as { entries: unknown[] }[])[0]!.entries).toEqual([{ label: "Bow" }]);
    d.sections.push({ key: "t", title: " ", columns: 2, fields: [], entries: [startEntry("number")] });
    expect(toRaw(d).sections).toHaveLength(1);
  });

  it("writes what an attack's critical does, and reads it back; one with no test has none", () => {
    const d = draft(), a = d.sections[2]!.entries[0]!;
    Object.assign(a, { dtype: "Slashing", critType: "Necrotic", critDamage: "+1d6", tags: "silver, magic", pierce: "5", effects: [newEffect({ name: "Prone" }), newEffect({ name: "Bleeding", turns: "1d4", crit: true })] });
    const sheet = parseSheetJson(JSON.stringify(toRaw(d)));
    expect(sheet.sections[2]!.entries[0]).toMatchObject({ type: "Slashing", critType: "Necrotic", effects: [{ name: "Prone" }, { name: "Bleeding", turns: "1d4", crit: true }] });
    expect(jsonRollables(sheet).find(r => r.label === "Sword")).toMatchObject({ setup: { critType: "Necrotic", critDamage: "+1d6", tags: ["silver", "magic"], pierce: 5, effects: [{ name: "Prone" }, { name: "Bleeding", crit: true }] } });
    expect(toRaw(fromSheet(sheet))).toEqual(toRaw(d));
    a.tests = false;
    const untested = parseSheetJson(JSON.stringify(toRaw(d))).sections[2]!.entries[0]!;
    expect(untested.critType).toBeUndefined();
  });

  it("writes an attack's test, damage, type, effects and turn cost, and reads them back", () => {
    const d = draft();
    const a = d.sections[2]!.entries[0]!;
    Object.assign(a, { tests: false, dtype: "Fire", turn: "bonus", effects: [newEffect({ name: "Burning", turns: "1d4" }), newEffect({ name: " " })] });
    const sheet = parseSheetJson(JSON.stringify(toRaw(d)));
    const e = sheet.sections[2]!.entries[0]!;
    expect(e).toMatchObject({ test: false, type: "Fire", turn: "bonus", effects: [{ name: "Burning", turns: "1d4" }], damage: "1d6" });
    expect(e.roll).toBeUndefined();
    const [hit, dmg] = jsonRollables(sheet).filter(r => r.label === "Sword");
    expect(hit).toMatchObject({ kind: "attack", roll: "", setup: { test: false, type: "Fire", turn: "bonus" } });
    expect(dmg).toMatchObject({ kind: "damage", roll: "1d6" });
    expect(toRaw(fromSheet(sheet))).toEqual(toRaw(d));
    a.hurts = false;
    const noHurt = parseSheetJson(JSON.stringify(toRaw(d))).sections[2]!.entries[0]!;
    expect(noHurt.hurts).toBe(false);
    expect([noHurt.damage, noHurt.type]).toEqual([undefined, undefined]);
  });

  it("drops attack keys it can't read", () => {
    const sheet = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [{ title: "A", entries: [
      { label: "Bite", kind: "attack", roll: "+2", test: true, turn: "lunch", effects: [{ name: "Poison", turns: "forever" }, "Slow"] },
      { label: "Book", test: false, type: "Fire" },
    ] }] }));
    const [bite, book] = sheet.sections[0]!.entries;
    expect(bite).toMatchObject({ effects: [{ name: "Poison" }, { name: "Slow" }] });
    expect(bite!.test).toBeUndefined();
    expect(bite!.turn).toBe("lunch");                       // a turn option by name: the table's turn list says which it knows
    expect(book!.test).toBeUndefined();
    expect(book!.type).toBeUndefined();
  });

  it("writes table columns and cells, totals them leaving out what's off, and reads them back", () => {
    const d = draft();
    const weight = newField({ name: "Weight", type: "number", total: true }), school = newField({ name: "School", type: "choice", options: "Fire, Ice" });
    const worn = newField({ name: "Worn", type: "check" });
    const items = newSection("Gear", [startEntry("text", "Sword"), startEntry("text", "Armor"), startEntry("text", "Rope")], 2, [weight, school, worn]);
    items.entries[0]!.cells = { [weight.key]: "2", [school.key]: "Fire", [worn.key]: true };
    items.entries[1]!.cells = { [weight.key]: "=%Strength*3" };
    items.entries[1]!.check = true;                                   // turned off: not in the total
    items.entries[2]!.cells = { [weight.key]: "1", [school.key]: "Earth" };
    d.sections[0]!.entries[0]!.value = "4";
    d.sections.push(items, newSection("Load", [startEntry("number", "Carried")]));
    d.sections.at(-1)!.entries[0]!.value = "=%{Gear.Weight}";
    const raw = toRaw(d) as any;
    expect(raw.sections.at(-2).fields).toEqual([{ name: "Weight", type: "number", total: true }, { name: "School", type: "choice", options: ["Fire", "Ice"] }, { name: "Worn", type: "check" }]);
    const sheet = parseSheetJson(JSON.stringify(raw));
    const shown = withEdits(sheet, {});
    const gear = shown.sections.at(-2)!;
    expect(gear.entries.map(e => e.cells)).toEqual([{ Weight: 2, School: "Fire", Worn: true }, { Weight: 12 }, { Weight: 1 }]);
    expect(gear.totals).toEqual({ Weight: 3 });
    expect(shown.sections.at(-1)!.entries[0]!.value).toBe(3);
    const back = fromSheet(sheet).sections.at(-2)!;
    expect(back.fields.map(f => [f.name, f.type, f.options, f.total])).toEqual([["Weight", "number", "", true], ["School", "choice", "Fire, Ice", false], ["Worn", "check", "", false]]);
    expect(back.entries[1]!.cells[back.fields[0]!.key]).toBe("=%Strength*3");
    expect(back.entries[0]!.cells[back.fields[2]!.key]).toBe(true);
  });

  it("drops columns and cells it can't read", () => {
    const sheet = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [{ title: "A",
      fields: [{ name: "N", type: "number" }, { name: "n", type: "text" }, { name: "C", type: "choice" }, { name: "T", type: "weird", total: true }, "bad"],
      entries: [{ label: "E", cells: { N: "lots", T: 5, Other: 1 } }, { label: "F", cells: { N: "=%Nope" } }] }] }));
    const s = withEdits(sheet, {}).sections[0]!;
    expect(s.fields).toEqual([{ name: "N", type: "number" }, { name: "T", type: "text" }]);
    expect(s.entries[0]!.cells).toEqual({ T: "5" });
    expect(s.entries[1]!.cellWrong).toEqual({ N: { why: "name", ref: "Nope" } });
  });

  it("names usual columns its own way, removes them, and says entries in the chat instead of rolling them", () => {
    const d = draft(), attrs = d.sections[0]!;
    attrs.labels = { roll: "Bonus" };
    attrs.entries[1]!.say = true;
    attrs.entries[1]!.roll = "+2";
    const sheet = parseSheetJson(JSON.stringify(toRaw(d)));
    expect(sheet.sections[0]!.labels).toEqual({ roll: "Bonus" });
    expect(sheet.sections[0]!.entries[1]).toMatchObject({ label: "Dexterity", roll: "+2", say: true });
    expect(jsonRollables(sheet).map(r => r.label)).not.toContain("Dexterity");
    expect(jsonRollables(sheet).map(r => r.label)).toContain("Strength");
    const back = fromSheet(sheet).sections[0]!;
    expect(back.labels).toEqual({ roll: "Bonus" });
    expect(back.entries[1]!.say).toBe(true);

    attrs.hidden = ["roll"];
    attrs.fields = [newField({ name: "Score", type: "number" })];
    attrs.entries[0]!.cells = { [attrs.fields[0]!.key]: "14" };
    const cut = parseSheetJson(JSON.stringify(toRaw(d))).sections[0]!;
    expect(cut.labels).toBeUndefined();
    expect(cut.entries[0]).toEqual({ label: "Strength", cells: { Score: 14 } });
    expect(fromSheet({ name: "x", sections: [cut] }).sections[0]!.hidden).toEqual(["value"]);
  });
});

it("a section players may add to stays marked through the file", () => {
  const d: Draft = { name: "A", system: "", notes: "", sections: [{ ...newSection("Inventário", [startEntry("text")]), addable: true }, newSection("Atributos", [startEntry("number")])] };
  d.sections.forEach(s => s.entries.forEach(e => { e.label = "x"; }));
  const raw = toRaw(d) as { sections: { addable?: boolean }[] };
  expect(raw.sections.map(s => s.addable)).toEqual([true, undefined]);
  expect(fromSheet(parseSheetJson(JSON.stringify(raw))).sections.map(s => s.addable)).toEqual([true, undefined]);
});

it("a section of an action kind takes its fields as columns, and keeps its kind and list links", () => {
  const kind = { name: "Magia", fields: [
    { name: "Círculo", type: "number" as const }, { name: "Execução", type: "choice" as const, list: "Execução" }, { name: "CD", type: "formula" as const }] , costs: [] };
  const s = ofKind(newSection("Magias", [startEntry("text", "Sono")], 2, [newField({ name: "círculo", type: "number" })]), kind);
  expect(s.kind).toBe("Magia");
  expect(s.fields.map(f => [f.name, f.type, f.list])).toEqual([["círculo", "number", undefined], ["Execução", "choice", "Execução"], ["CD", "number", undefined]]);
  s.entries[0]!.cells = { [s.fields[1]!.key]: "Padrão" };
  const raw = toRaw({ name: "Hero", system: "", notes: "", sections: [s] }) as { sections: { kind?: string; fields: { list?: string }[]; entries: { cells?: object }[] }[] };
  expect(raw.sections[0]).toMatchObject({ kind: "Magia", fields: [{}, { list: "Execução" }, {}], entries: [{ cells: { Execução: "Padrão" } }] });
  const back = fromSheet(parseSheetJson(JSON.stringify(raw))).sections[0]!;
  expect([back.kind, back.fields[1]!.list]).toEqual(["Magia", "Execução"]);
  expect(ofKind(back, undefined).kind).toBeUndefined();
});

it("keeps what it doesn't ask for: actions, library links, passives, bookmarks, an attack's defense and what it ends", () => {
  const file = {
    format: "criticaltable-sheet", name: "Hero",
    sections: [
      { title: "Main", entries: [
        { label: "Wis", value: 3 }, { label: "PM", value: 10, max: 10 },
        { label: "Heal", pin: true, action: { kind: "Power", fields: { Range: "Touch" }, cost: [{ resource: "PM", formula: "1+%Wis" }], steps: [{ do: "heal", formula: "2d8+%Wis" }] } },
        { label: "Blessed", check: true, on: true, passive: { step: "atk", dice: "+1d4" } },
        { label: "Sword", kind: "attack", roll: "+5", damage: "1d8", defense: "Reflex", remove: ["Prone"], cost: [{ resource: "PM", value: 1, each: true }] },
      ] },
      { title: "Spells", kind: "Magia", fields: [{ name: "Circle", type: "number" }], entries: [
        { label: "Fireball", from: "Bola de Fogo", cells: { Circle: 3 }, action: { steps: [{ do: "atk", dice: "6d6" }] } },
      ] },
    ],
  };
  const sheet = parseSheetJson(JSON.stringify(file)), d = fromSheet(sheet);
  expect(parseSheetJson(JSON.stringify(toRaw(d)))).toEqual(sheet);
  expect(d.sections[0]!.entries[2]!.kept!.action!.cost).toEqual([{ resource: "PM", formula: "1+%Wis" }]);
  // a cell emptied in the workshop doesn't come back from the kept action
  const spell = d.sections[1]!.entries[0]!;
  spell.cells = {};
  expect(parseSheetJson(JSON.stringify(toRaw(d))).sections[1]!.entries[0]!.action!.fields).toBeUndefined();
});

describe("the sheet's tabs", () => {
  const on = (...list: string[]): Draft => ({ ...draft(), sections: list.map((x, i) => { const [title, tab] = x.split("@"); return { ...newSection(), key: String(i), title: title!, tab }; }) });
  const as = (d: Draft) => d.sections.map(s => (s.tab ? `${s.title}@${s.tab}` : s.title));
  it("are named as the sections first do, renamed together, and joined by a name there already", () => {
    const d = on("a@Main", "b", "c@Fight", "d@main ");
    expect(tabNames(d)).toEqual(["Main", "Fight"]);
    expect(as(renamedTab(d, "Main", " First "))).toEqual(["a@First", "b", "c@Fight", "d@First"]);
    expect(as(renamedTab(d, "Main", "fight"))).toEqual(["a@Fight", "b", "c@Fight", "d@Fight"]);
    expect(as(renamedTab(d, "Main", "MAIN"))).toEqual(["a@MAIN", "b", "c@Fight", "d@MAIN"]);
    expect(renamedTab(d, "Main", "  ")).toBe(d);
  });
  it("change places without moving what each one shows", () => {
    expect(as(withTabOrder(on("head", "a@A", "a2@A", "mid", "b@B", "a3@A"), ["A", "B"]))).toEqual(["head", "a@A", "a2@A", "mid", "a3@A", "b@B"]);
    expect(as(withTabOrder(on("head", "a@A", "b@B", "a2@A", "foot"), ["B", "A"]))).toEqual(["head", "b@B", "a@A", "a2@A", "foot"]);
  });
  it("move only a tab's first section over one on every tab, when it's in the way", () => {
    const d = withTabOrder(on("a@A", "mid", "b@B", "b2@B", "c@C"), ["C", "B", "A"]);
    expect(tabNames(d)).toEqual(["C", "B", "A"]);
    expect(as(d)).toEqual(["c@C", "b@B", "a@A", "mid", "b2@B"]);
  });
});
