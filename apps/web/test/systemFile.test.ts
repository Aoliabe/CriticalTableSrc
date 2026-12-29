import { describe, expect, it } from "vitest";
import { otherName, CONVERTERS, DEFAULT_SYSTEM, SYSTEM_FORMAT, cleanConverters, cleanSystem, withConverters, type System, matchResources, cleanResources, readSystemFile, systemFile, systemOf, withEffects, onlyParts, partsOf } from "@criticaltable/shared";

const resources = [{ id: 4, name: "Life", color: "#ff0000", kind: "bar" as const, target: true }, { id: 9, name: "Mana", color: "#0000ff", kind: "value" as const }];
const saved = systemFile("My rules", { ...DEFAULT_SYSTEM, effects: [{ name: "Blessed", mods: [{ rollable: "Will", value: 1 }] }] }, resources);

describe("a system file", () => {
  it("keeps the rules, resources (without ids) and effects under the name given", () => {
    expect(saved).toMatchObject({ format: SYSTEM_FORMAT, version: 1, name: "My rules", rolls: DEFAULT_SYSTEM.rolls, effects: [{ name: "Blessed" }] });
    expect(saved.resources).toEqual([{ name: "Life", color: "#ff0000", kind: "bar", target: true }, { name: "Mana", color: "#0000ff", kind: "value" }]);
  });

  it("reads back what was saved, whether it ends in .json or .txt, with or without a BOM", () => {
    const text = JSON.stringify(saved);
    expect(readSystemFile(text, "x.json")).toMatchObject(saved);
    expect(readSystemFile("﻿" + text, "x.txt")).toMatchObject(saved);
  });

  it("takes its name from the file when it has none", () => {
    expect(readSystemFile(JSON.stringify({ ...saved, name: "" }), "House rules.txt")?.name).toBe("House rules");
    expect(readSystemFile(JSON.stringify({ rolls: { dice: 2 } }), "")?.name).toBe("");
  });
  it("tells when the file goes by another name than the system inside", () => {
    expect(otherName("Tormenta20 v2.json", { name: "Tormenta20 v1" })).toBe("Tormenta20 v2");
    expect(otherName("tormenta20  V1.JSON", { name: "Tormenta20 v1" })).toBeUndefined();
    expect(otherName("A B.json", { name: "A: B" })).toBeUndefined();                  // a name no file can have
    expect(otherName("", { name: "Tormenta20" })).toBeUndefined();
  });

  it("takes one written by hand, cleaned", () => {
    const read = readSystemFile(JSON.stringify({ name: "  Hand   made ", resources: [{ name: "Life", color: "red", target: "yes" }, { name: "life" }, { name: "" }, { name: "Grit", kind: "value" }] }));
    expect(read?.name).toBe("Hand made");
    expect(read?.rolls).toEqual(DEFAULT_SYSTEM.rolls);
    expect(read?.resources).toEqual([{ name: "Life", color: "#e53935", kind: "bar" }, { name: "Grit", color: "#e53935", kind: "value" }]);
  });

  it("refuses what isn't one", () => {
    expect(readSystemFile("{ not json")).toBeNull();
    expect(readSystemFile("[]")).toBeNull();
    expect(readSystemFile("{}")).toBeNull();
    expect(readSystemFile(JSON.stringify({ name: "Only a name" }))).toBeNull();
    expect(readSystemFile(JSON.stringify({ format: "criticaltable-effects", effects: [] }))).toBeNull();
  });
});

describe("loading a system on a table", () => {
  it("keeps the ids of resources with the same name, so tokens keep their values", () => {
    expect(matchResources(resources, [{ name: "life", color: "#00ff00", kind: "bar" }, { name: "Luck", color: "#00ff00", kind: "value" }]))
      .toEqual([{ id: 4, name: "life", color: "#00ff00", kind: "bar" }, { name: "Luck", color: "#00ff00", kind: "value" }]);
  });

  it("brings the file's effects in: same name takes the file's, others are added", () => {
    const table = [{ name: "Blessed", mods: [{ rollable: "Will", value: 1 }] }, { name: "Slow", mods: [{ rollable: "Ref", value: -2 }] }];
    const file = [{ name: "blessed", mods: [{ rollable: "Will", value: 3 }] }, { name: "Hasted", mods: [{ rollable: "Ref", value: 2 }] }];
    expect(withEffects(table, file).map(e => `${e.name}:${e.mods[0].value}`)).toEqual(["blessed:3", "Slow:-2", "Hasted:2"]);
    const s = systemOf({ ...saved, name: "Other", effects: file }, { ...DEFAULT_SYSTEM, effects: table });
    expect(s.name).toBe("Other");
    expect(s.effects).toHaveLength(3);
  });
});

describe("files of other versions", () => {
  const table: System = cleanSystem({
    ...DEFAULT_SYSTEM, name: "Ours",
    rolls: { ...DEFAULT_SYSTEM.rolls, die: 20 }, criticals: { ...DEFAULT_SYSTEM.criticals, threat: 19, times: 3 },
    measures: { unit: "m", diagonals: "exact" },
    targets: { ...DEFAULT_SYSTEM.targets, defense: ["Defense"], types: ["fire"], soak: ["Temp HP", "HP"], armorDoes: "flat", armorBy: "DR",
      marks: { steps: [{ at: "Major", n: 2 }], below: 1, every: 0 }, rules: [{ name: "Ward", kind: "resist", types: ["fire"], value: 50 }] },
  });
  const load = (file: object, fileName = "") => systemOf(readSystemFile(JSON.stringify(file), fileName)!, table);

  it("an older file with fewer rules changes only what it has", () => {
    const s = load({ format: SYSTEM_FORMAT, version: 1, name: "Old", criticals: { times: 4 }, targets: { players: "approve", marks: { every: 4 } } });
    expect(s.name).toBe("Old");
    expect(s.criticals).toEqual({ ...table.criticals, times: 4 });
    expect(s.measures).toEqual(table.measures);
    expect(s.targets).toEqual({ ...table.targets, players: "approve", marks: { ...table.targets.marks, every: 4 } });
  });

  it("a newer file's unknown rules and sections are left out, the known ones taken", () => {
    const s = load({ format: SYSTEM_FORMAT, version: 2, measures: { unit: "ft", hexes: "flat" }, shields: [{ name: "Aegis" }], targets: { save: "none", someday: true } });
    expect(s.measures).toEqual({ ...table.measures, unit: "ft" });
    expect(s.targets).toEqual({ ...table.targets, save: "none" });
    expect(s).not.toHaveProperty("shields");
  });

  it("a hand-written file with only damage rules or effects is taken; rules keep the table's types", () => {
    const s = load({ targets: { rules: [{ name: "Ward", kind: "resist", type: "fire", value: 25 }] } });
    expect(s.targets.rules).toEqual([{ name: "Ward", kind: "resist", types: ["fire"], value: 25 }]);        // an older one "type"
    expect(s.name).toBe("Ours");
    expect(load({ effects: [{ name: "Hasted", mods: [{ rollable: "Ref", value: 2 }] }] }, "Haste.txt").effects.map(e => e.name)).toEqual(["Hasted"]);
  });

  it("other main dice bring their best as the critical, unless the file says one", () => {
    expect(load({ rolls: { count: 3, die: 6, way: "total" } }).criticals.threat).toBe(18);
    expect(load({ rolls: { count: 3, die: 6 }, criticals: { threat: 17 } }).criticals.threat).toBe(17);
    expect(load({ rolls: { advantage: false } }).criticals.threat).toBe(19);
  });

  it("what every critical does goes with the file; one without it keeps the table's", () => {
    const does = { type: "fire", puts: [{ name: "Bleeding", turns: "1d4" }] }, ours = { ...table, criticals: { ...table.criticals, ...does } };
    const file = readSystemFile(JSON.stringify(systemFile("Bloody", ours, [])))!, old = readSystemFile(JSON.stringify({ criticals: { times: 4 } }))!;
    expect(systemOf(file, table).criticals).toMatchObject(does);
    expect(systemOf(old, ours).criticals).toMatchObject({ ...does, times: 4 });
  });

  it("a whole file still sets every rule", () => {
    const whole = systemFile("Whole", { ...DEFAULT_SYSTEM, effects: [] }, []);
    expect(systemOf(readSystemFile(JSON.stringify(whole))!, table)).toEqual({ ...DEFAULT_SYSTEM, name: "Whole" });
  });

  it("resources of the same name keep what the file doesn't say of them", () => {
    const ours = [{ id: 4, name: "HP", color: "#ff0000", kind: "bar" as const, target: true }];
    const read = readSystemFile(JSON.stringify({ resources: [{ name: "hp" }, { name: "Luck", kind: "value" }] }))!;
    expect(matchResources(ours, read.resources, read.given.resources))
      .toEqual([{ id: 4, name: "hp", color: "#ff0000", kind: "bar", target: true }, { name: "Luck", color: "#e53935", kind: "value" }]);
    const off = readSystemFile(JSON.stringify({ resources: [{ name: "HP", color: "#00ff00", kind: "value", target: false }] }))!;
    expect(matchResources(ours, off.resources, off.given.resources)).toEqual([{ id: 4, name: "HP", color: "#00ff00", kind: "value" }]);
  });

  it("a resource says it changes the sheet only when its kind wouldn't", () => {
    expect(cleanResources([{ name: "HP", sheet: false }, { name: "Mana", sheet: true }, { name: "Def", kind: "value", sheet: false }, { name: "Grit", kind: "value", sheet: true }]))
      .toEqual([{ name: "HP", color: "#e53935", kind: "bar", sheet: false }, { name: "Mana", color: "#e53935", kind: "bar" },
        { name: "Def", color: "#e53935", kind: "value" }, { name: "Grit", color: "#e53935", kind: "value", sheet: true }]);
    const ours = [{ id: 4, name: "HP", color: "#ff0000", kind: "bar" as const, sheet: false }];
    const read = readSystemFile(JSON.stringify({ resources: [{ name: "HP" }] }))!;
    expect(matchResources(ours, read.resources, read.given.resources)[0]!.sheet).toBe(false);       // left out: stays
  });
});
describe("converters", () => {
  const a = { name: "a.js", code: "function convert(d) { return d; }" }, b = { name: "b.js", code: "function convert(d) { return 1; }" };
  it("keeps several, in order, each name once, within limits", () => {
    expect(cleanConverters([a, b, { ...a, code: "x" }, { name: "empty.js", code: " " }])).toEqual([a, b]);
    const many = Array.from({ length: CONVERTERS.count + 2 }, (_, i) => ({ name: `${i}.js`, code: "x" }));
    expect(cleanConverters(many)).toHaveLength(CONVERTERS.count);
    const big = "x".repeat(CONVERTERS.chars / 3);
    expect(cleanConverters([{ name: "1", code: big }, { name: "2", code: big }, { name: "3", code: big }, { name: "4", code: "y" }]).map(c => c.name)).toEqual(["1", "2", "3"]);
  });
  it("reads the one converter older systems and files had", () => {
    expect(cleanSystem({ converter: a }).converters).toEqual([a]);
    expect(readSystemFile(JSON.stringify({ ...systemFile("Old", DEFAULT_SYSTEM, []), converter: a }))!.converters).toEqual([a]);
  });
  it("a file's converters replace those of the same name and come first; a file without any leaves the table's", () => {
    const newA = { ...a, code: "function convert() { return 2; }" };
    expect(withConverters([a, b], [newA])).toEqual([newA, b]);
    const table: System = { ...DEFAULT_SYSTEM, converters: [a, b] };
    expect(systemOf(systemFile("None", DEFAULT_SYSTEM, []), table).converters).toEqual([a, b]);
    expect(systemFile("Both", table, []).converters).toEqual([a, b]);
  });
});

describe("holds", () => {
  it("are read, cleaned, and merged by name", () => {
    const own = cleanSystem({ holds: [{ name: "Concentration", max: 99, over: "oldest", down: true }, { name: "concentration" }, { name: " " }, { name: "Bind", max: 2, over: "x", down: 1 }] } as any);
    expect(own.holds).toEqual([{ name: "Concentration", max: 20, over: "oldest", down: true }, { name: "Bind", max: 2, over: "refuse" }]);
    const file = readSystemFile(JSON.stringify({ ...systemFile("New", DEFAULT_SYSTEM, []), holds: [{ name: "bind", max: 3, over: "oldest" }] }))!;
    expect(systemOf(file, own).holds).toEqual([{ name: "bind", max: 3, over: "oldest" }, own.holds[0]]);
    expect(systemOf(systemFile("None", DEFAULT_SYSTEM, []), own).holds).toEqual(own.holds);
    expect(systemFile("Mine", own, []).holds).toEqual(own.holds);
  });
});

describe("importing some sections of a system", () => {
  const text = JSON.stringify({
    format: SYSTEM_FORMAT, version: 1, name: "Mine",
    rolls: { die: 12 }, measures: { unit: "m" },
    resources: [{ name: "Mana", color: "#0000ff", kind: "bar" }],
    effects: [{ name: "Haste", mods: [] }],
  });
  it("lists only the sections the file has", () => {
    const read = readSystemFile(text)!;
    expect(partsOf(read)).toEqual(["rolls", "measures", "resources", "effects"]);
  });
  it("leaves the unticked sections as the table has them", () => {
    const read = readSystemFile(text)!, mine: System = cleanSystem({ ...DEFAULT_SYSTEM, measures: { ...DEFAULT_SYSTEM.measures, unit: "ft" } });
    const some = onlyParts(read, ["rolls", "resources"]);
    const after = systemOf(some, mine);
    expect(after.rolls.die).toBe(12);
    expect(after.measures.unit).toBe("ft");
    expect(after.effects).toEqual(mine.effects);
    expect(some.resources.map(r => r.name)).toEqual(["Mana"]);
    expect(onlyParts(read, ["rolls"]).resources).toEqual([]);
  });
});

describe("macros in a system file", () => {
  const file = systemFile("Mine", DEFAULT_SYSTEM, [], [], [
    { name: "Init", icon: "", color: "#AA0000", lines: ["/r 1d20+%Init"], for: ["pc"] },
    { name: "init", icon: "", color: null, lines: ["again"] },
    { name: "Nothing", icon: "", color: null, lines: [" "] },
    { name: "Long", icon: "", color: null, lines: ["x".repeat(501)] },
  ]);
  it("keeps those that work, each name once, and reads them back as a part to tick", () => {
    expect(file.macros).toEqual([{ name: "Init", icon: "", color: "#aa0000", lines: ["/r 1d20+%Init"], for: ["pc"] }]);
    const read = readSystemFile(JSON.stringify(file))!;
    expect(read.macros).toEqual(file.macros);
    expect(partsOf(read)).toContain("macros");
    expect(onlyParts(read, ["rolls"]).macros).toEqual([]);
    expect("macros" in systemFile("Mine", DEFAULT_SYSTEM, [])).toBe(false);
  });
});

describe("model sheets in a system file", () => {
  const sheet = { format: "criticaltable-sheet", name: "Hero", sections: [] };
  const file = systemFile("Mine", DEFAULT_SYSTEM, [], [
    { title: "Hero", for: ["pc", "npc"], sheet },
    { title: "Beast", for: ["npc", "monster"], sheet: { ...sheet, name: "Beast" } },
    { title: "Bad", for: ["monster"], sheet: { name: "not a sheet" } },
  ]);
  it("carries the sheets themselves, each kind of token once", () => {
    expect(file.models?.map(m => [m.title, m.for])).toEqual([["Hero", ["pc", "npc"]], ["Beast", ["monster"]]]);
  });
  it("reads them back, and they're a part to tick", () => {
    const read = readSystemFile(JSON.stringify(file))!;
    expect(read.models?.[0]?.sheet).toEqual(sheet);
    expect(partsOf(read)).toContain("models");
    expect(onlyParts(read, ["rolls"]).models).toEqual([]);
  });
  it("leaves them out when there are none", () => {
    expect("models" in systemFile("Mine", DEFAULT_SYSTEM, [])).toBe(false);
  });
});
