// What a critical does, by the game's rules.
import { describe, expect, it } from "vitest";
import { CRIT_EFFECTS, DEFAULT_GRID, DEFAULT_SYSTEM, cleanSystem, cleanTableEffects, convertersFor, isModelSheet, critOf, critMultipliesAll, critPutsFor, criticalDamage, ownCritical, initiativeRoll, mainDice, measured, readRoll, sheetRoll, testOf, skillOf, attackOutcome, type Rolls } from "@criticaltable/shared";

describe("the damage of a critical", () => {
  it.each([
    ["dice", "1d8+4", 2, "2d8+4", 1], ["dice", "d6+2d8-1", 3, "3d6+6d8-1", 1], ["dice", "4d6kh3", 2, "8d6kh3", 1], ["dice", "2d6r1!+3", 2, "4d6r1!+3", 1], ["all", "2d6r<=2+1", 2, "4d6r<=2+2", 1],
    ["most", "4d6dl1", 2, "4d6dl1+18", 1],
    ["all", "1d8+4", 2, "2d8+8", 1], ["all", "2d6-1", 3, "6d6-3", 1],
    ["most", "1d8+4", 2, "1d8+4+8", 1], ["most", "2d6+1d4", 3, "2d6+1d4+32", 1], ["most", "1d8-1d4", 2, "1d8-1d4+8", 1],
    ["total", "1d8+4", 2, "1d8+4", 2], ["none", "1d8+4", 2, "1d8+4", 1],
  ] as const)("%s: %s ×%i", (effect, damage, times, roll, by) => {
    expect(criticalDamage(damage, effect, times)).toEqual({ roll, times: by });
  });
});

it.each([
  ["3d10+8", "total", "3d10+8"], ["+1d8", "total", "(2d6+4)*2+1d8"], ["+1d8", "dice", "4d6+4+1d8"], ["+-2", "all", "4d6+8-2"], ["+", "total", ""], ["", "total", ""],
] as const)("an attack's own critical damage %s with the rule %s is %s", (own, effect, roll) => {
  expect(ownCritical("2d6+4 slashing", own, effect, 2)).toBe(roll);
});

it("multiplies an attack's extra damage only when it multiplies everything", () => {
  expect(CRIT_EFFECTS.filter(critMultipliesAll)).toEqual(["all", "total"]);
});

it("what the sheet says counts when the game has it so", () => {
  const c = DEFAULT_SYSTEM.criticals;
  expect(critOf(c, { threat: 18, times: 3 })).toEqual({ threat: 18, times: 3 });
  expect(critOf(c, { threat: 20, times: 2 })).toEqual({ threat: 20, times: 2 });
  expect(critOf({ ...c, sheetThreat: false, sheetTimes: false }, { threat: 18, times: 3 })).toEqual({ threat: 20, times: 2 });
  expect(critOf({ ...c, threat: 19, times: 3 }, { threat: 20, times: 2 })).toEqual({ threat: 19, times: 3 });
});

describe("what every critical does besides its damage", () => {
  it("is nothing until the game says so; cleaned: each effect once, three at most, a duration it knows", () => {
    expect(cleanSystem({}).criticals).toMatchObject({ type: "", puts: [] });
    const { type, puts } = cleanSystem({ criticals: { type: "  Piercing ", puts: [{ name: "Bleeding", turns: "1D4" }, { name: "bleeding" }, { name: "Prone", turns: "soon" }, {}, "x", { name: "Dazed", turns: 2 }, { name: "Fourth" }] } }).criticals;
    expect(type).toBe("Piercing");
    expect(puts).toEqual([{ name: "Bleeding", turns: "1d4" }, { name: "Prone" }, { name: "Dazed", turns: "2" }]);
  });
  it("gives way to an attack's own", () => {
    const c = cleanSystem({ criticals: { puts: [{ name: "Bleeding" }, { name: "Prone" }] } }).criticals, names = (own: { name: string; crit?: boolean }[]) => critPutsFor(c, own).map(p => p.name);
    expect(names([])).toEqual(["Bleeding", "Prone"]);
    expect(names([{ name: "Poisoned" }, { name: "prone" }])).toEqual(["Bleeding"]);     // one it puts on any hit stays its own
    expect(names([{ name: "Blinded", crit: true }])).toEqual([]);
  });
});

describe("a check", () => {
  const d20 = DEFAULT_SYSTEM.rolls, of = (r: Partial<Rolls>): Rolls => ({ ...d20, ...r });
  const under = of({ die: 100, way: "under" }), pool = of({ die: 10, way: "pool", success: 8, advantage: false }), three = of({ count: 3, die: 6, way: "under" });
  it.each([
    [d20, "+7", "1d20+7"], [d20, "- 2 stealth", "1d20-2 stealth"], [d20, "+7+1d4 bless", "1d20+7+1d4 bless"], [d20, "adv", "2d20kh1"], [d20, "adv +7 stealth", "2d20kh1+7 stealth"], [d20, "DIS stealth", "2d20kl1 stealth"],
    [d20, "adv 1d20+3", "2d20kh1+3"], [d20, "disadvantage 5", "2d20kl1+5"], [d20, "2d6+3 sword", "2d6+3 sword"], [d20, "45", "45"], [d20, "adventure", "adventure"], [d20, "adv 2d6", "adv 2d6"],
    [under, "45 spot", "1d100<=45 spot"], [under, "adv 45", "2d100kl1<=45"], [under, "dis 45", "2d100kh1<=45"], [under, "1d100", "1d100"],
    [pool, "6 brawl", "6d10>=8 brawl"], [pool, "adv 6", "adv 6"], [pool, "0", "1d10>=8"], [three, "12", "3d6<=12"], [three, "adv 12", "4d6kl3<=12"],
  ])("%#: what's written", (rolls, written, dice) => { expect(readRoll(rolls, written)).toBe(dice); });
  it("from a sheet is the game's", () => {
    expect(sheetRoll(d20, "1d20+7")).toBe("1d20+7");
    expect(sheetRoll(d20, "1d20-1", "dis")).toBe("2d20kl1-1");
    expect(sheetRoll(under, "1d20+45")).toBe("1d100<=45");
    expect(sheetRoll(pool, "1d20+4")).toBe("4d10>=8");
    expect(sheetRoll(pool, "2d6+1")).toBe("2d6+1");
    expect(sheetRoll(pool, "1d10+4")).toBe("4d10>=8");                 // a JSON sheet's "+4"
    expect(sheetRoll(three, "3d6+12", "adv")).toBe("4d6kl3<=12");
  });
  it("of a sheet's roll, whatever it's written as; what's already against a number stays", () => {
    expect([d20, under, pool].map(r => ["7", "+7", "1d20+7", ""].map(x => testOf(r, x)))).toEqual([
      ["1d20+7", "1d20+7", "1d20+7", "1d20"], ["1d100<=7", "1d100<=7", "1d100<=7", "1d100<=0"], ["7d10>=8", "7d10>=8", "7d10>=8", "1d10>=8"]]);
    expect(testOf(pool, "5d10!>=7")).toBe("5d10!>=7");
    expect(["1d20+7", "1d100<=45", "6d10!>=8"].map(skillOf)).toEqual([7, 45, 6]);
  });
  it("against a defense: a pool's successes, or its own number", () => {
    const of = (expression: string, total: number, defense: number | null) => attackOutcome({ expression, total }, defense, "ge", 3);
    expect([of("6d10>=8", 2, 3), of("6d10>=8", 3, 3), of("6d10>=8", 6, 3), of("6d10>=8", 0, 0), of("6d10>=8", 1, null)]).toEqual(["miss", "hit", "crit", "miss", "hit"]);
    expect([of("1d100<=45", 45, 90), of("1d100<=45", 46, 1), of("1d100<45", 45, null)]).toEqual(["hit", "miss", "miss"]);
    expect([of("1d20+5", 14, 15), of("1d20+5", 18, 15), of("1d20", 1, null)]).toEqual(["miss", "crit", "hit"]);
  });
  it("of a pool that explodes rolls more dice", () => {
    expect(readRoll({ ...pool, explode: true }, "6 brawl")).toBe("6d10!>=8 brawl");
  });
  it("starts a fight with the main dice", () => {
    expect([d20, under, pool, three].map(r => initiativeRoll("+3", mainDice(r)))).toEqual(["1d20+3", "1d100+3", "1d10+3", "3d6+3"]);
  });
  it("is cleaned, with a critical its dice can show", () => {
    expect(cleanSystem({ rolls: { count: 9, die: 7, way: "x", success: 99, advantage: "no" } }).rolls).toEqual({ count: 5, die: 20, way: "total", success: 20, advantage: true, luck: "cancel", luckDice: 1, explode: false });
    const s = cleanSystem({ rolls: { count: 1, die: 100, way: "under" }, criticals: { threat: 300 } });
    expect(s.criticals.threat).toBe(99);
    expect(cleanSystem({ rolls: { die: 12 } }).criticals.threat).toBe(12);
  });
});

it("rules that came in broken are the default ones", () => {
  expect(cleanSystem(null)).toEqual(DEFAULT_SYSTEM);
});

it("the table measures in its own unit", () => {
  const meters = { ...DEFAULT_SYSTEM, measures: { unit: "m", diagonals: "one" } as const };
  expect(measured(DEFAULT_GRID, DEFAULT_SYSTEM.measures)).toBe(DEFAULT_GRID);
  const m = measured(DEFAULT_GRID, meters.measures);
  expect(m).toEqual({ ...DEFAULT_GRID, unit: "m", perCell: 1.5 });
  expect(measured(m, DEFAULT_SYSTEM.measures)).toEqual(DEFAULT_GRID);
});

it("keeps the master's effects named once, each with something it changes", () => {
  expect(cleanTableEffects([{ name: " A  very long effect name, longer than a token's ", mods: [{ rollable: "Will", value: 2.7 }, { rollable: "", value: 1 }, { rollable: "Fort", value: 0 }] },
    { name: "a very long effect name, longer than a token's", mods: [] }, { name: 7 }, null])).toEqual([{ name: "A very long effect name, longer than a t", mods: [{ rollable: "Will", value: 2 }] }]);
  expect(cleanTableEffects("x")).toEqual([]);
});

it("model sheets and converters go by the kind of token", () => {
  const model = { asset: 7, title: "Sheet", type: "json" as const };
  const { models: _, ...before } = DEFAULT_SYSTEM;
  const old = cleanSystem({ ...before, model } as any);                     // a table from before: one model for all
  expect(old.models).toEqual({ pc: model, npc: model, monster: model });
  expect(isModelSheet(old, 7)).toBe(true);
  expect(isModelSheet(old, 8)).toBe(false);
  const s = cleanSystem({ ...DEFAULT_SYSTEM, models: { monster: model, npc: { asset: "x" } }, converters: [
    { name: "All", code: "a", for: ["pc", "npc", "monster"] },
    { name: "Beasts", code: "b", for: ["monster", "nope"] },
  ] } as any);
  expect(s.models).toEqual({ monster: model });
  expect(s.converters.map(c => c.for)).toEqual([undefined, ["monster"]]);
  expect(convertersFor(s.converters, "monster").map(c => c.name)).toEqual(["All", "Beasts"]);
  expect(convertersFor([s.converters[1]!, s.converters[0]!], "pc").map(c => c.name)).toEqual(["All", "Beasts"]);
});
