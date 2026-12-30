import { describe, expect, it } from "vitest";
import { cleanSystem, cleanVars, withParams, luckAt, netLuck, testOf, cleanEffectRes, cleanTableEffects, cleanEffectValue, eachTurn, putOn, takeOff, fixedPart, give, refsOf, resolveValue, resolvedText, rollValue, rollSided, sidedRange } from "@criticaltable/shared";
import { bonusText, effectBonus, effectDamage, effectLuck, luckText, markDamage, modText, sheetFx, withBonus, withEffectsRoll } from "../src/shared/effectMods";

const made = [
  { name: "Blessed", mods: [{ rollable: "Fortitude", value: 2 }, { rollable: "Will", value: 1 }] },
  { name: "Slowed", mods: [{ rollable: "fortitude", value: -3 }, { rollable: "Sword (damage)", value: -1 }] },
];

describe("extra damage with a type", () => {
  const all = "Rolagens de dano", book = cleanTableEffects([
    { name: "Arma Flamejante", params: [{ name: "Elemento", text: "Fogo" }], mods: [{ rollable: all, value: 1 }, { rollable: all, value: "1d6", type: "%Elemento" }] },
    { name: "Chama", group: "x", mods: [{ rollable: all, value: 2, type: "Fogo" }] },
    { name: "Brasa", group: "x", mods: [{ rollable: all, value: 5, type: "fogo" }, { rollable: "Arco (dano)", value: 1, type: "Frio" }] },
    { name: "Fraco", mods: [{ rollable: all, value: -2, type: "Fogo" }] }]);
  it("is a part of its own, not a bonus to the roll", () => {
    expect(book[0]!.mods).toHaveLength(2);
    const on = [{ name: "Arma Flamejante" }];
    expect(effectDamage(on, book, ["Espada (dano)", all])).toEqual([{ name: "Arma Flamejante", type: "Fogo", dice: "1d6" }]);
    expect(effectBonus(on, book, [all])).toMatchObject({ bonus: 1, dice: [] });
    expect(JSON.stringify(sheetFx(on, book, [], [all]))).not.toContain("1d6");
    expect(effectDamage([{ name: "Arma Flamejante", texts: { elemento: "Frio" } }], book, [all])[0]!.type).toBe("Frio");
  });
  it("only what adds; the biggest of a group; one attack's own (a dice pool's flat damage)", () => {
    const on = [{ name: "Chama" }, { name: "Brasa" }, { name: "Fraco" }];
    expect(effectDamage(on, book, [all])).toEqual([{ name: "Brasa", type: "fogo", dice: "5" }]);
    expect(effectDamage(on, book, ["Arco (dano)", all]).map(x => x.type)).toEqual(["fogo", "Frio"]);
  });
});

describe("effects on a token's rolls", () => {
  it("adds up the effects on the token that change that roll, each once", () => {
    const b = effectBonus([{ name: "blessed" }, { name: "Slowed" }, { name: "Blessed" }, { name: "Poisoned" }], made, ["Fortitude"]);
    expect(b).toEqual({ bonus: -1, dice: [], from: [{ name: "Blessed", value: 2 }, { name: "Slowed", value: -3 }] });
    expect(bonusText(b)).toBe("Blessed +2, Slowed −3");
    expect(effectBonus([{ name: "Slowed" }], made, ["Sword (dano)", "Sword (damage)"]).bonus).toBe(-1);
    expect(effectBonus([{ name: "Blessed" }], made, ["Reflex"])).toEqual({ bonus: 0, dice: [], from: [] });
  });
  it("puts the bonus into the roll's own number", () => {
    expect(withBonus("1d20+7", 2)).toBe("1d20+9");
    expect(withBonus("1d20+1", -1)).toBe("1d20");
    expect(withBonus("2d6", -1)).toBe("2d6-1");
    expect(withBonus("1d8+2d6", 3)).toBe("1d8+2d6+3");
    expect(withBonus("2d6 + 3", -5)).toBe("2d6-2");
    expect(withBonus("+3", -5)).toBe("-2");
    expect(withBonus("45", 5)).toBe("50");
    expect(withBonus("1d20+7", 0)).toBe("1d20+7");
  });
  it("takes dice as well as numbers: added to rolls, rolled for resources", () => {
    expect([cleanEffectValue("1d4", 999), cleanEffectValue("+2", 999), cleanEffectValue(" -1D6+1 ", 999), cleanEffectValue("0", 999), cleanEffectValue("d", 999), cleanEffectValue(5000, 999)])
      .toEqual(["1d4", 2, "-1d6+1", null, null, 999]);
    const b = effectBonus([{ name: "Bless" }, { name: "Blessed" }], [...made, { name: "Bless", mods: [{ rollable: "Fortitude", value: "1d4" }] }], ["Fortitude"]);
    expect(b.bonus).toBe(2);
    expect(b.dice).toEqual(["+1d4"]);
    expect(bonusText(b)).toBe("Bless +1d4, Blessed +2");
    expect(withEffectsRoll("1d20+7", b)).toBe("1d20+9+1d4");
    expect(["5d10>=8", "1d100 <= 45", "d10>=8"].map(r => withEffectsRoll(r, b))).toEqual(["7d10>=8", "1d100<=47", "3d10>=8"]);   // more dice, a higher number
    expect(rollValue("2d6+1", () => 0.99)).toBe(13);
    expect(rollValue("-1d4", () => 0)).toBe(-1);
    const all = [{ id: 1, name: "Defense", kind: "value" as const }, { id: 2, name: "HP", kind: "bar" as const }];
    const given = give({ "1": { v: 10, m: null } }, [{ resource: "defense", value: "1d4", when: "while" }], all, () => 0.99);
    expect(given).toEqual({ res: { "1": { v: 14, m: null } }, gave: { "1": 4 }, took: {} });
    expect(eachTurn({ "2": { v: 5, m: 20 } }, [{ resource: "HP", value: "1d6", when: "turn" }], all, () => 0).changed).toEqual({ "2": 1 });
  });
});

describe("decimals (Speed 7.5 m)", () => {
  const all = [{ id: 1, name: "Speed", kind: "value" as const }, { id: 2, name: "HP", kind: "bar" as const }];
  it("are kept on resources, up to 2, and not on rolls", () => {
    expect(cleanEffectRes([{ resource: "Speed", value: -1.5, when: "while" }, { resource: "HP", value: "2,555", when: "turn" }], 40).map(r => r.value)).toEqual([-1.5, 2.56]);
    expect([cleanEffectValue(1.5, 99), cleanEffectValue("1.5", 99), cleanEffectValue("1.5.2", 99, true), cleanEffectValue(0.001, 99, true)]).toEqual([1, null, null, null]);
  });
  it("are given and taken back without dust", () => {
    const b = { res: { "1": { v: 0.3, m: null } }, effects: [] }, e = { id: "a", name: "Slow", turns: null, by: "x" };
    const on = putOn(b, e, { res: [{ resource: "Speed", value: -0.1, when: "while" }] }, all);
    expect([on.res["1"]!.v, on.effects[0]!.gave]).toEqual([0.2, { "1": -0.1 }]);
    expect(takeOff(on, () => true, all).res).toEqual(b.res);
    expect(eachTurn({ "2": { v: 0.1, m: 20 } }, [{ resource: "HP", value: 0.2, when: "turn" }], all).changed).toEqual({ "2": 0.2 });
  });
  it("work in formulas: whole for a roll, with decimals for a resource", () => {
    const vars = cleanVars({ Speed: 7.5 }, ["Speed"]);
    expect([rollValue("-%Speed", undefined, vars), resolveValue("-%Speed", vars), rollValue("1.5*2+%Speed", undefined, vars)]).toEqual([-7.5, -7, 10.5]);
    expect(resolveValue("1d4+%Speed", vars, true)).toBe("1d4+7");
    expect(cleanEffectValue("%Level * 1,5", 99)).toBe("%Level*1.5");
    expect(withParams({ images: 2.5 }, [{ count: "Images", params: [{ name: "Images" }] }])).toEqual({ images: 2 });
  });
});

describe("formulas with the caster's values", () => {
  it("are kept as written, with + and − (and * or / after a value), one dice at most, and a value of the caster's", () => {
    expect(cleanEffectValue("+5 + %CHA", 9999)).toBe("5+%CHA");
    expect(cleanEffectValue("%Imagens * 2", 9999)).toBe("%Imagens*2");
    expect(cleanEffectValue("1d4+%{ Armor  class }", 9999)).toBe("1d4+%{Armor class}");
    expect(cleanEffectValue("-%Defense", 9999)).toBe("-%Defense");
    for (const bad of ["5**%CHA", "1d4*2", "1d4+1d6+%CHA", "%", "%{}", "5 %CHA", "%CHA+"]) expect(cleanEffectValue(bad, 9999)).toBeNull();
  });
  it("come to a number or dice with the caster's values; one it hasn't counts 0", () => {
    expect(resolveValue("5+%CHA", { cha: 4 })).toBe(9);
    expect(resolveValue("1d4+%Strength-1", { strength: 3 })).toBe("1d4+2");
    expect(resolveValue("-1d6+%X", { x: 2 })).toBe("-1d6-2");
    expect(resolveValue("-%Defense", {})).toBe(0);
    expect(resolveValue(3, { cha: 4 })).toBe(3);
    expect(rollValue("2+%CHA", () => 0, { cha: 1 })).toBe(3);
    expect(refsOf("1d4+%{Armor class}-%CHA")).toEqual(["Armor class", "CHA"]);
    expect(fixedPart("1d20+5")).toBe(5);
    expect(fixedPart("2d6")).toBe(0);
    expect(fixedPart("-1")).toBe(-1);
    expect(resolvedText("5+%CHA", { cha: 4 })).toBe("+5+%CHA = +9");
  });
  it("count on the bearer's rolls with the values of whoever put it on", () => {
    const aura = [{ name: "Aura", mods: [{ rollable: "Will", value: "%CHA" }] }];
    expect(effectBonus([{ name: "Aura", vars: { cha: 3 } }], aura, ["Will"]).bonus).toBe(3);
    expect(effectBonus([{ name: "Aura" }], aura, ["Will"]).bonus).toBe(0);
  });
});

describe("which part of a bar an effect changes", () => {
  const all = [{ id: 2, name: "PV", kind: "bar" as const }], hurt = { "2": { v: 10, m: 30 } };
  const made = (part?: "now" | "max" | "both", when: "while" | "turn" = "while") => ({ res: cleanEffectRes([{ resource: "PV", value: "5+%CAR", when, part }], 40) });
  const on = (part?: "now" | "max" | "both") => putOn({ res: hurt, effects: [] }, { id: "e", name: "Aura", turns: 1, vars: { car: 3 } } as never, made(part), all);
  it("now heals once and isn't taken back; max and both are", () => {
    const now = on("now");
    expect(now.res["2"]).toEqual({ v: 18, m: 30 });
    expect(takeOff(now, () => true, all).res["2"]).toEqual({ v: 18, m: 30 });
    expect(on("max").res["2"]).toEqual({ v: 10, m: 38 });
    expect(takeOff(on("max"), () => true, all).res["2"]).toEqual({ v: 10, m: 30 });
    expect(on("both").res["2"]).toEqual({ v: 18, m: 38 });
    expect(on().res["2"]).toEqual({ v: 18, m: 38 });                 // saved before it could be picked: as it was
  });
  it("each turn: now by default, or the most", () => {
    expect(eachTurn(hurt, made(undefined, "turn").res, all, undefined, { car: 3 }).res["2"]).toEqual({ v: 18, m: 30 });
    expect(eachTurn(hurt, made("max", "turn").res, all, undefined, { car: 3 }).res["2"]).toEqual({ v: 10, m: 38 });
  });
  it("now and max as two changes: the most grows first, so an empty bar fills", () => {
    const res = cleanEffectRes([{ resource: "PV", value: 10, when: "while", part: "now" }, { resource: "PV", value: 10, when: "while", part: "max" }], 40);
    expect(res).toHaveLength(2);
    const b = putOn({ res: { "2": { v: 0, m: 0 } }, effects: [] }, { id: "e", name: "Shield", turns: 1 } as never, { res }, all);
    expect(b.res["2"]).toEqual({ v: 10, m: 10 });
  });
});

describe("a penalty on a bar comes back when it ends", () => {
  const all = [{ id: 1, name: "Defesa", kind: "bar" as const }, { id: 2, name: "Temp", kind: "bar" as const }];
  const pen = (value: number, part?: "max" | "both") => ({ res: cleanEffectRes([{ resource: "Defesa", value, when: "while", part }], 40) });
  const put = (b: { res: any; effects: any[] }, id: string, m: ReturnType<typeof pen>) => putOn(b, { id, name: id, turns: 1 } as never, m, all);
  const bar = (v: number, m: number) => ({ res: { "1": { v, m } }, effects: [] as any[] });
  const roundTrip = (b: ReturnType<typeof bar>, m: ReturnType<typeof pen>) => { const on = put(b, "a", m); return [on.res["1"], takeOff(on, () => true, all).res["1"]]; };
  it("with what it took, no more", () => {
    expect(roundTrip(bar(23, 23), pen(-5))).toEqual([{ v: 18, m: 18 }, { v: 23, m: 23 }]);
    expect(roundTrip(bar(10, 23), pen(-5))).toEqual([{ v: 5, m: 18 }, { v: 10, m: 23 }]);
    expect(roundTrip(bar(3, 20), pen(-5))).toEqual([{ v: 0, m: 15 }, { v: 3, m: 20 }]);
    expect(roundTrip(bar(3, 3), pen(-5))).toEqual([{ v: 0, m: 0 }, { v: 3, m: 3 }]);
    expect(roundTrip(bar(-10, 20), pen(-5))).toEqual([{ v: -10, m: 15 }, { v: -10, m: 20 }]);
    expect(roundTrip(bar(10, 23), pen(-5, "max"))).toEqual([{ v: 10, m: 18 }, { v: 10, m: 23 }]);
  });
  it("two at once, ended in either order; damage meanwhile stays", () => {
    const two = put(put(bar(23, 23), "a", pen(-5)), "b", pen(-2));
    expect(two.res["1"]).toEqual({ v: 16, m: 16 });
    for (const [x, y] of [["a", "b"], ["b", "a"]]) expect(takeOff(takeOff(two, e => e.id === x, all), e => e.id === y, all).res["1"]).toEqual({ v: 23, m: 23 });
    const hit = { ...two, res: { ...two.res, "1": { v: 12, m: 16 } } };
    expect(takeOff(hit, () => true, all).res["1"]).toEqual({ v: 19, m: 23 });
  });
  it("a bonus used up stays used", () => {
    const on = put(bar(10, 10), "a", pen(5));
    expect(takeOff({ ...on, res: { "1": { v: 3, m: 15 } } }, () => true, all).res["1"]).toEqual({ v: 3, m: 10 });
  });
});

describe("damage each turn with a type", () => {
  const all = [{ id: 1, name: "HP", kind: "bar" as const }, { id: 2, name: "Temp", kind: "bar" as const }];
  const one = (x: object) => cleanEffectRes([{ resource: "HP", value: -3, when: "turn", type: " fire ", ...x }], 40)[0];
  it("is kept only on what a turn takes from what the bearer has", () => {
    expect(one({})).toEqual({ resource: "HP", value: -3, when: "turn", type: "fire" });
    expect(one({ value: "-1d6" })?.type).toBe("fire");
    for (const x of [{ value: 3 }, { when: "while" }, { part: "max" }, { type: 5 }, { type: " " }]) expect(one(x)).not.toHaveProperty("type");
  });
  it("goes through the rules given, and says each change; without a type, straight from the bar", () => {
    const res = { "1": { v: 5, m: 20 }, "2": { v: 2, m: 2 } }, asked: any[] = [];
    const r = eachTurn(res, [one({ value: "-1d6+1" })!], all, () => 0.5, undefined, d => { asked.push(d); return { "2": 2, "1": 9 }; });
    expect(asked[0]).toMatchObject({ resource: "HP", amount: 5, max: 7, type: "fire" });
    expect(r.res).toEqual({ "1": { v: -4, m: 20 }, "2": { v: 0, m: 2 } });
    expect(r.lines).toEqual([{ id: "1", n: -9, type: "fire", dice: "1d6 (4) + 1 = 5" }, { id: "2", n: -2, type: "fire" }]);      // its dice, once
    expect(eachTurn(res, [one({})!], all, undefined, undefined, () => ({})).lines).toEqual([{ id: "1", n: 0, type: "fire" }]);
    expect(eachTurn(res, [one({ type: "", value: -9 })!], all, undefined, undefined, () => { throw new Error("not asked"); }).res["1"]).toEqual({ v: 0, m: 20 });
    expect(eachTurn({ "1": { v: -10, m: 20 } }, [one({ type: "" })!], all).res["1"]).toEqual({ v: -10, m: 20 });      // never lifted to 0
  });
});

describe("effects of one stacking group", () => {
  const book = [
    { name: "Bless", group: "Divine", mods: [{ rollable: "Attack", value: 2 }] },
    { name: "Prayer", group: "divine", mods: [{ rollable: "Attack", value: 1 }, { rollable: "Attack", value: "1d4" }] },
    { name: "Curse", group: "Divine", mods: [{ rollable: "Attack", value: -2 }] },
    { name: "Doom", group: "Divine", mods: [{ rollable: "Attack", value: -1 }] },
    { name: "Haste", mods: [{ rollable: "Attack", value: 1 }] },
  ];
  it("counts only the biggest bonus and the biggest penalty of a group; the rest add up", () => {
    const b = effectBonus(["Bless", "Prayer", "Curse", "Doom", "Haste"].map(name => ({ name })), book, ["Attack"]);
    expect(b.bonus).toBe(-1);                // Prayer's 1d4 (2.5) beats Bless's +2 and its own +1; Curse -2; Haste +1
    expect(b.dice).toEqual(["+1d4"]);
    expect(b.from.map(f => f.name)).toEqual(["Prayer", "Curse", "Haste"]);
  });
  it("adds up as before when no effect has a group", () => {
    expect(effectBonus([{ name: "blessed" }, { name: "Slowed" }], made, ["Fortitude"]).bonus).toBe(-1);
  });
});

describe("the zero rule: a loss never heals, a heal never hurts", () => {
  const hp = [{ id: 1, name: "HP", kind: "bar" }] as never, at = { "1": { v: 5, m: 10 } };
  it("goes by the first sign written", () => {
    expect([rollSided("-1d4-3", () => 0), rollSided("1d4-3", () => 0), rollSided("1d4-3", () => 0.99), rollSided("%x", () => 0, { x: -4 })]).toEqual([0, 0, 1, 0]);
    expect([sidedRange("-1d6+3"), sidedRange("1d4-3"), sidedRange(5), sidedRange("1d6+%x")]).toEqual([{ least: 4, most: 9 }, { least: 0, most: 1 }, null, null]);
  });
  it("holds once and on each turn, where a 0 is said; what lasts may cross", () => {
    expect(give(at, [{ resource: "HP", value: "1d4-3", when: "while", part: "now" }], hp, () => 0).res).toEqual(at);
    expect(eachTurn(at, [{ resource: "HP", value: "1d4-3", when: "turn" }], hp, () => 0)).toEqual({ res: at, changed: {}, lines: [{ id: "1", n: 0, dice: "1d4 (1) - 3 = -2" }] });
    expect(eachTurn(at, [{ resource: "HP", value: "-1d6-%x", when: "turn" }], hp, () => 0, { x: -3 })).toMatchObject({ changed: {}, lines: [{ n: 0 }] });
    expect(give(at, [{ resource: "HP", value: "1d4-3", when: "while", part: "max" }], hp, () => 0).res["1"]!.m).toBe(8);
  });
});

describe("rolls an effect makes better or worse", () => {
  const book = cleanTableEffects([
    { name: "Blinded", mods: [{ rollable: "Attack rolls", luck: "worse" }, { rollable: "", luck: "better", at: true }, { rollable: "Perception", value: -5 }] },
    { name: "Prone", mods: [{ rollable: "Attack rolls", luck: "worse" }, { rollable: "Melee", luck: "better", at: true }, { rollable: "Ranged", luck: "worse", at: true }] },
    { name: "Blessed", group: "x", mods: [{ rollable: "Attack rolls", luck: "better" }] }, { name: "Hero", group: "x", mods: [{ rollable: "Attack rolls", luck: "better" }] },
    { name: "Nothing", mods: [{ rollable: "", luck: "better" }, { rollable: "", value: 2 }] }]);
  const on = (...names: string[]) => names.map(name => ({ name }));
  it("is kept with no number, and is told", () => {
    expect(book[0]!.mods).toEqual([{ rollable: "Attack rolls", value: 0, luck: "worse" }, { rollable: "", value: 0, luck: "better", at: true }, { rollable: "Perception", value: -5 }]);
    expect(book.find(e => e.name === "Nothing")?.mods ?? []).toEqual([]);
    expect(book[1]!.mods.map(modText)).toEqual(["Attack rolls: disadvantage", "Melee attacks at it: advantage", "Ranged attacks at it: disadvantage"]);
    expect(book[0]!.mods.slice(2).map(modText)).toEqual(["Perception \u22125"]);
  });
  it("counts each effect once, and one of a group; it's never a bonus", () => {
    const l = effectLuck(on("Blinded", "Blinded", "Prone", "Blessed", "Hero"), book, ["Sword", "attack rolls"]);
    expect(l).toMatchObject({ better: 1, worse: 2 });
    expect(luckText(effectLuck(on("Blinded"), book, ["attack rolls"]))).toBe("\u25BC Blinded");
    expect(effectBonus(on("Blinded"), book, ["Attack rolls"])).toMatchObject({ bonus: 0, from: [] });
    expect(luckAt(on("Prone"), book, ["melee"])).toEqual({ better: 1, worse: 0 });
    expect(luckAt(on("Prone"), book, [])).toEqual({ better: 0, worse: 0 });
  });
  it("a mark: damage and luck for whoever put it on alone, or for every attack with its tag", () => {
    const made = cleanTableEffects([
      { name: "Hunter's Mark", mods: [{ rollable: "", value: "1d6", type: "Force", at: true, mine: true }, { rollable: "", luck: "better", at: true, mine: true }] },
      { name: "Oiled", mods: [{ rollable: "Fire", value: 5, type: "Fire", at: true }] }]);
    expect(made[0]!.mods).toEqual([{ rollable: "", value: "1d6", type: "Force", at: true, mine: true }, { rollable: "", value: 0, luck: "better", at: true, mine: true }]);
    expect(made.flatMap(e => e.mods.map(modText))).toEqual(["Attacks at it: ++1d6 Force (only whoever put it)", "Attacks at it: advantage (only whoever put it)", "Fire attacks at it: ++5 Fire"].map(x => x.replace("++", "+")));
    const targets = [{ id: "a", effects: [{ name: "hunter's mark", src: "ann" }, { name: "Oiled" }] }, { id: "b", effects: [{ name: "Hunter's Mark", src: "ann" }] }, { id: "c", effects: [{ name: "Hunter's Mark", src: "bob" }, { name: "Hunter's Mark" }] }];
    expect(markDamage(targets, made, [], "ann")).toEqual([{ name: "Hunter's Mark", type: "Force", dice: "1d6", only: ["a", "b"] }]);
    expect(markDamage(targets, made, ["fire"], "zed")).toEqual([{ name: "Oiled", type: "Fire", dice: "5", only: ["a"] }]);
    expect(luckAt(targets[0]!.effects, made, [], "ann")).toEqual({ better: 1, worse: 0 });
    expect(luckAt(targets[0]!.effects, made, [], "bob")).toEqual({ better: 0, worse: 0 });
    expect(effectDamage([{ name: "Oiled" }], made, ["Fire"])).toEqual([]);              // not its bearer's own attacks
  });
  it("one of each cancels, or each one counts, as the game says; a pool gains dice", () => {
    const rolls = (r: object) => cleanSystem({ rolls: { count: 1, die: 20, way: "total", advantage: true, ...r } }).rolls, l = { better: 1, worse: 2 };
    expect(netLuck(rolls({}), l)).toBe(0);
    expect(netLuck(rolls({ luck: "count" }), l)).toBe(-1);
    expect(netLuck(rolls({ advantage: false }), l)).toBe(0);
    expect(testOf(rolls({}), "+7", 1)).toBe("2d20kh1+7");
    const pool = rolls({ way: "pool", die: 10, success: 8, luck: "count", luckDice: 2 });
    expect(testOf(pool, "5", 1)).toBe("7d10>=8");
    expect(testOf(pool, "3d10>=8", -2)).toBe("1d10>=8");
    expect(testOf(rolls({ way: "under", die: 100 }), "1d100<=45", 1)).toBe("2d100kl1<=45");
  });
});
