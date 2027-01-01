// Rolls on targets: which "/r" opens the pop-up, what a hit does to a resource, and what players are told.
import { describe, expect, it } from "vitest";
import { turnDamage, type HurtRules, pierceLeft, armorCut, amountOn, damageParts, hitAmount, hitParts, diceText, effectsOn, cleanSystem, turnsOnSave, aimedRoll, afterHit, marksOf, spread, forPlayers, outcomeOf, ruled, ruledStack, rulesFor, signedDice, type TargetRule, type ChatMessage } from "@criticaltable/shared";

describe("rolls on targets", () => {
  it("open for signed dice, not for checks", () => {
    expect(signedDice("/r -2d6+4 sword")).toEqual({ way: "hurt", dice: "2d6+4 sword" });
    expect(signedDice("/r +2d8+2")).toEqual({ way: "heal", dice: "2d8+2" });
    expect(signedDice("/r +7")).toBeNull();
    expect(signedDice("/r 1d20+5")).toBeNull();
  });
  it("heal up to the max; hurt without a floor; nothing on an empty resource", () => {
    expect(afterHit({ v: 5, m: 12 }, "heal", 20)).toEqual({ v: 12, m: 12 });
    expect(afterHit({ v: 3, m: 12 }, "hurt", 5)).toEqual({ v: -2, m: 12 });
    expect(afterHit({ v: null, m: 10 }, "hurt", 4)).toEqual({ v: 6, m: 10 });
    expect(afterHit({ v: null, m: null }, "hurt", 4)).toBeNull();
    expect(afterHit({ v: 15, m: 12 }, "heal", 3)).toEqual({ v: 15, m: 12 });
  });
  it("players get no hidden targets nor deltas", () => {
    const m = { id: 1, result: { targeted: { way: "hurt", amount: 3, applied: true, map: "a", hits: [
      { token: "a", name: "Orc", res: 1, resName: "HP", delta: -3 }, { token: "b", name: "Ghost", res: 1, resName: "HP", delta: -3, hidden: true }],
      placed: [{ token: "a", id: "x" }, { token: "b", id: "y" }] } } } as unknown as ChatMessage;
    expect(forPlayers(m).result!.targeted).toMatchObject({ hits: [{ token: "a", name: "Orc", res: 1, resName: "HP" }], placed: [{ token: "a", id: "x" }] });
    expect(forPlayers(m).result!.targeted!.hits[0]).not.toHaveProperty("delta");
  });
  it("an attack hits at ≥ or >, and crits by a margin", () => {
    expect(outcomeOf(15, 15, "ge", 0)).toBe("hit");
    expect(outcomeOf(15, 15, "gt", 0)).toBe("miss");
    expect(outcomeOf(25, 15, "ge", 10)).toBe("crit");
    expect(outcomeOf(24, 15, "ge", 10)).toBe("hit");
    expect(outcomeOf(40, 15, "ge", 0)).toBe("hit");
  });
  it("rules: immunity, % and flat in the master's order, less healing, max roll", () => {
    const r = (kind: string, value = 0) => ({ name: "x", kind, types: [], value }) as TargetRule;
    expect(ruled(10, 12, "hurt", [r("immune")], "flat")).toBe(0);
    expect(ruled(10, 12, "hurt", [r("resist", 50), r("reduce", 4)], "flat")).toBe(3);
    expect(ruled(10, 12, "hurt", [r("resist", 50), r("reduce", 4)], "percent")).toBe(1);
    expect(ruled(10, 12, "hurt", [r("vuln", 100)], "flat")).toBe(20);
    expect(ruled(10, 12, "heal", [r("heal", 50)], "flat")).toBe(5);
    expect(ruled(10, 16, "heal", [r("max")], "flat")).toBe(16);
    const ward: TargetRule = { name: "Fire ward", kind: "resist", types: ["fire", "acid"], value: 50 };
    expect(rulesFor([ward], [{ name: "fire ward" }], ["slashing", "cold"])).toEqual([]);
    expect(rulesFor([ward], [{ name: "fire ward" }], ["slashing", "fire"])).toHaveLength(1);
    expect(rulesFor([ward], [{ name: "fire ward" }], ["acid"])).toHaveLength(1);                 // any of its types
    expect(rulesFor([{ ...ward, types: [] }], [{ name: "fire ward" }], ["slashing"])).toHaveLength(1);    // none: all damage
  });
  it("a weakness adds a flat amount, once per attack, only to damage that gets through", () => {
    const r = (kind: string, value = 0, types: string[] = [], more = {}) => ({ name: "", kind, types, value, ...more }) as TargetRule;
    const silver = r("weak", 5, ["silver"]);
    expect(ruled(10, 12, "hurt", [silver], "flat")).toBe(15);
    expect(ruled(0, 12, "hurt", [silver], "flat")).toBe(0);
    expect(ruled(10, 12, "hurt", [silver, r("immune")], "flat")).toBe(0);
    expect(ruled(10, 12, "heal", [silver], "flat")).toBe(10);
    expect(ruled(4, 12, "hurt", [silver, r("reduce", 7)], "flat")).toBe(2);                     // before the reductions
    expect(rulesFor([silver], undefined, ["slashing"])).toEqual([]);
    expect(rulesFor([silver], undefined, ["slashing", "Silver"])).toHaveLength(1);
    expect(ruledStack([{ amount: 6, rules: [silver] }, { amount: 4, rules: [silver] }], "hurt", "flat")).toBe(15);
    expect(ruledStack([{ amount: 0, rules: [silver] }, { amount: 4, rules: [silver] }], "hurt", "flat")).toBe(9);
  });
  it("an attack ignores some of the flat reductions, then of the flat armor", () => {
    const rd = { name: "", kind: "reduce", types: [], value: 10 } as TargetRule, fire = { ...rd, types: ["fire"], value: 3 };
    expect(ruled(8, 12, "hurt", [rd], "flat", 5)).toBe(3);
    expect(ruled(8, 12, "hurt", [rd], "flat", 999)).toBe(8);
    expect(ruledStack([{ amount: 8, rules: [rd] }, { amount: 6, rules: [rd, fire] }], "hurt", "flat", 11)).toBe(12);
    expect(pierceLeft(5, [[rd]])).toBe(0);
    expect(pierceLeft(12, [[rd], [rd]])).toBe(2);                                               // the same rule on two parts: once
    expect(armorCut(8, "flat", "4", () => null, 3)).toBe(7);
    expect(armorCut(8, "flat", "4", () => null, 9)).toBe(8);
    expect(armorCut(8, "percent", "50", () => null, 9)).toBe(4);
  });
  it("only the biggest of each kind of rule, when the table says so", () => {
    const r = (kind: string, value: number, types: string[] = []) => ({ name: "", kind, types, value }) as TargetRule;
    const all = [r("weak", 5, ["fire"]), r("weak", 10, ["magic"]), r("reduce", 3), r("reduce", 8)];
    expect(ruled(20, 20, "hurt", rulesFor(all, undefined, ["fire", "magic"]), "flat")).toBe(24);
    expect(ruled(20, 20, "hurt", rulesFor(all, undefined, ["fire", "magic"], undefined, undefined, true), "flat")).toBe(22);
  });
  it("rules for every token, and reductions by one of the token's resources", () => {
    const soak: TargetRule = { name: "", kind: "reduce", types: ["fire"], value: 0, by: "Fire soak" };
    const look = (n: string) => (n === "Fire soak" ? 6 : null);
    expect(rulesFor([soak], undefined, ["fire"], look)).toEqual([{ ...soak, value: 6 }]);      // no effect needed
    expect(rulesFor([soak], undefined, ["cold"], look)).toEqual([]);
    expect(rulesFor([soak], undefined, ["fire"], () => null)).toEqual([]);                 // a token without it: nothing
    expect(ruled(10, 12, "hurt", rulesFor([soak], [], ["fire"], look), "flat")).toBe(4);
    const old = { name: "", kind: "immune", type: "FIRE", value: 0, by: "X" };                       // one "type", as files had it
    expect(cleanSystem({ targets: { types: ["cut"], elements: ["fire"], rules: [{ ...soak, types: ["fire", "Cut", "ice", "fire"] }, old] } }).targets.rules)
      .toEqual([{ name: "", kind: "reduce", types: ["fire", "cut"], value: 0, by: "Fire soak" }, { name: "", kind: "immune", types: ["fire"], value: 0 }]);
  });
  it("only atk, heal and save open the pop-up", () => {
    expect(aimedRoll("/r atk 2d6+4 Sword")).toEqual({ way: "hurt", dice: "2d6+4", label: "Sword" });
    expect(aimedRoll("/r heal 2d8+2")).toEqual({ way: "heal", dice: "2d8+2", label: "" });
    expect(aimedRoll("/r heal max(2d8+2) Cure")).toEqual({ way: "heal", dice: "max(2d8+2)", label: "Cure" });
    expect(aimedRoll("/r atk")).toEqual({ way: "hurt", dice: "", label: "" });
    expect(aimedRoll("/r save Fortitude")).toEqual({ way: "save", dice: "", label: "Fortitude" });
    expect(aimedRoll("/r effect Blessed")).toEqual({ way: "effect", dice: "", label: "Blessed" });
    expect(aimedRoll("/r save")).toEqual({ way: "save", dice: "", label: "" });
    expect(aimedRoll("/r 2d6+4")).toBeNull();
    expect(aimedRoll("/r -2d6")).toBeNull();
    expect(aimedRoll("/r 1d20+5 Fight")).toBeNull();
    expect(aimedRoll("/r saved 1d6")).toBeNull();
  });
  it("damage through resources in order, and thresholds into marks", () => {
    expect(spread(7, "hurt", [3, 10])).toEqual([3, 4]);
    expect(spread(2, "hurt", [3, 10])).toEqual([2, 0]);
    expect(spread(5, "hurt", [0, null, 10])).toEqual([0, 0, 5]);
    expect(spread(5, "heal", [0, 10])).toEqual([0, 5]);
    const dh = { steps: [{ at: "Major", n: 2 }, { at: "Severe", n: 3 }], below: 1, every: 0 };
    const look = (n: string) => ({ major: 7, severe: 14 } as Record<string, number>)[n.toLowerCase()] ?? null;
    expect([0, 3, 7, 13, 20].map(d => marksOf(d, dh, look))).toEqual([0, 1, 2, 2, 3]);
    const sw = { steps: [{ at: "Toughness", n: 0 }], below: 0, every: 4 };
    expect([5, 6, 9, 10, 14].map(d => marksOf(d, sw, () => 6))).toEqual([0, 0, 0, 1, 2]);
    expect(marksOf(9, { steps: [], below: 1, every: 0 }, look)).toBe(9);
    expect([turnsOnSave(3, "none"), turnsOnSave(3, "all"), turnsOnSave(3, "half"), turnsOnSave(null, "half")]).toEqual([undefined, 3, 2, null]);
    expect([3, 7, 20].map(d => marksOf(d, dh, look, 1))).toEqual([0, 1, 2]);         // armor: one step lower
    expect([6, 14].map(d => marksOf(d, sw, () => 6, 1))).toEqual([0, 0]);               // and no extras over the step
    const dr = (n: string) => ({ dr: 3, power: 2 } as Record<string, number>)[n.toLowerCase()] ?? null;
    expect([amountOn("DR + Power + 1", dr), amountOn("5", dr), amountOn("Shield", dr), amountOn("", dr)]).toEqual([6, 5, 0, 0]);
    expect([armorCut(10, "flat", "DR", dr), armorCut(2, "flat", "DR", dr), armorCut(11, "percent", "50", dr), armorCut(9, "percent", "150", dr)]).toEqual([7, 0, 5, 0]);
  });
});

describe("damage each turn, by the table's rules", () => {
  const all = [{ id: 1, name: "HP" }, { id: 2, name: "Temp" }, { id: 3, name: "RD Fogo" }, { id: 4, name: "Slots" }, { id: 5, name: "Major" }];
  const table = (x: Partial<HurtRules>): HurtRules => ({ rules: [], order: "flat", soak: ["Temp", "HP"], marks: { steps: [], below: 1, every: 0 }, armor: "", armorDoes: "off", armorBy: "", ...x });
  const hit = (amount: number, res: object, more: object = {}) => ({ resource: "HP", amount, max: amount, type: "fire", res: res as any, ...more });
  const hp = { "1": { v: 20, m: 20 } };
  it("Tormenta20: the bearer's own fire reduction, only against fire", () => {
    const t = table({ rules: [{ name: "", kind: "reduce", types: ["fire"], value: 0, by: "RD Fogo" }] }), res = { ...hp, "3": { v: 5, m: null } };
    expect(turnDamage(hit(7, res), [], t, all)).toEqual({ "1": 2 });
    expect(turnDamage(hit(7, res, { type: "cold" }), [], t, all)).toEqual({ "1": 7 });
    expect(turnDamage(hit(4, res), [], t, all)).toEqual({ "1": 0 });
  });
  it("5e: resistance by an effect, then temporary HP first", () => {
    const t = table({ rules: [{ name: "Fire ward", kind: "resist", types: ["fire"], value: 50 }] }), on = [{ id: "e", name: "Fire ward", turns: null }] as any[];
    const res = { ...hp, "2": { v: 3, m: 3 } };
    expect(turnDamage(hit(10, res), on, t, all)).toEqual({ "2": 3, "1": 2 });
    expect(turnDamage(hit(10, res), [], t, all)).toEqual({ "2": 3, "1": 7 });
    expect(turnDamage(hit(10, hp), [], t, all)).toEqual({ "1": 10 });                       // no Temp on this one
    expect(turnDamage(hit(4, res, { resource: "Slots" }), [], t, all)).toEqual({});             // it hasn't that
  });
  it("thresholds: marks, with armor that's always on; armor with slots isn't spent", () => {
    const marks = { steps: [{ at: "Major", n: 2 }], below: 1, every: 0 }, res = { ...hp, "5": { v: 7, m: null } };
    expect(turnDamage(hit(8, res), [], table({ marks }), all)).toEqual({ "1": 2 });
    expect(turnDamage(hit(8, res), [], table({ marks, armorDoes: "step" }), all)).toEqual({ "1": 1 });
    expect(turnDamage(hit(8, res), [], table({ marks, armorDoes: "step", armor: "Slots" }), all)).toEqual({ "1": 2 });
    expect(turnDamage(hit(8, res), [], table({ armorDoes: "flat", armorBy: "3" }), all)).toEqual({ "1": 5 });
  });
});

describe("damage rolls that stack", () => {
  const dr = { name: "", kind: "reduce" as const, types: [], value: 5 };
  it("takes a flat reduction once from the whole attack", () => {
    expect(ruledStack([{ amount: 8, rules: [dr] }, { amount: 6, rules: [dr] }], "hurt", "flat")).toBe(9);
    expect(ruled(8, undefined, "hurt", [dr], "flat") + ruled(6, undefined, "hurt", [dr], "flat")).toBe(4);
  });
  it("keeps each part's percentages and immunity", () => {
    const fire = { name: "", kind: "resist" as const, types: ["fire"], value: 50 }, imm = { name: "", kind: "immune" as const, types: ["cold"], value: 0 };
    expect(ruledStack([{ amount: 10, rules: [dr] }, { amount: 10, rules: [dr, fire] }], "hurt", "flat")).toBe(10);
    expect(ruledStack([{ amount: 10, rules: [] }, { amount: 10, rules: [imm] }], "hurt", "flat")).toBe(10);
  });
});

describe("damage rolls that stack, typed reductions", () => {
  it("takes a cold reduction only from the cold part, an all-damage one once", () => {
    const dr = { name: "", kind: "reduce" as const, types: [], value: 5 }, cold = { name: "", kind: "reduce" as const, types: ["cold"], value: 20 };
    expect(ruledStack([{ amount: 7, rules: [dr] }, { amount: 16, rules: [dr, cold] }], "hurt", "flat")).toBe(2);
    expect(ruledStack([{ amount: 7, rules: [dr] }, { amount: 16, rules: [dr, cold] }], "hurt", "percent")).toBe(2);
  });
});

describe("rules about attack tags, rules let past, amounts on the token, groups", () => {
  const dr = (more: Partial<TargetRule> = {}): TargetRule => ({ name: "", kind: "reduce", types: [], value: 5, ...more });
  it("lets damage with a rule's exceptions past it (DR 5/magic)", () => {
    const r = [dr({ except: ["magic"] })];
    expect(rulesFor(r, [], ["slashing"])).toHaveLength(1);
    expect(rulesFor(r, [], ["slashing", "Magic"])).toHaveLength(0);
  });
  it("is about tags like types", () => {
    const r = [{ name: "", kind: "resist" as const, types: ["ranged"], value: 50 }];
    expect(rulesFor(r, [], ["piercing", "ranged"])).toHaveLength(1);
    expect(rulesFor(r, [], ["piercing", "melee"])).toHaveLength(0);
  });
  it("reads its amount as resources and numbers, and still as one resource", () => {
    const look = (n: string) => ({ dr: 3, "fire soak": 10 } as Record<string, number>)[n.toLowerCase()] ?? null;
    expect(rulesFor([dr({ by: "DR + 2" })], [], [], look)[0]?.value).toBe(5);
    expect(rulesFor([dr({ by: "Fire soak" })], [], [], look)[0]?.value).toBe(10);
    expect(rulesFor([dr({ by: "Gone" })], [], [], look)).toHaveLength(0);
  });
  it("keeps only the biggest of each kind its effects of one group give", () => {
    const rules = [dr({ name: "Stoneskin", value: 5 }), dr({ name: "Barkskin", value: 3 }), dr({ name: "Shield", value: 2 }), { name: "Barkskin", kind: "resist" as const, types: [], value: 50 }];
    const groupOf = (e: string) => (e === "Shield" ? undefined : "skin");
    const got = rulesFor(rules, [{ name: "Stoneskin" }, { name: "Barkskin" }, { name: "Shield" }], [], undefined, groupOf);
    expect(got.map(r => `${r.name}:${r.kind}`)).toEqual(["Stoneskin:reduce", "Shield:reduce", "Barkskin:resist"]);
    expect(rulesFor(rules, [{ name: "Stoneskin" }, { name: "Barkskin" }], [])).toHaveLength(3);    // no groups: all of them
  });
  it("gives every part of the damage the roll's tags", () => {
    const parts = damageParts({ amount: 8, type: "slashing", tags: ["magic"], more: [{ expression: "1d6", total: 3, kind: "fire" }] } as Parameters<typeof damageParts>[0]);
    expect(parts.map(p => p.kinds.filter(Boolean))).toEqual([["slashing", "magic"], ["fire", "magic"]]);
  });
  it("a critical's type takes the place of the damage's own, its other parts keep theirs", () => {
    const t = { amount: 8, type: "slashing", element: "fire", tags: ["magic"], attack: { crit: { threat: 20, times: 2, type: "necrotic" } }, more: [{ expression: "1d6", total: 3, kind: "cold" }] } as unknown as Parameters<typeof damageParts>[0];
    const first = (crit: boolean) => damageParts(t, undefined, crit)[0]!.kinds.filter(Boolean), last = (crit: boolean) => damageParts(t, undefined, crit).at(-1)!.kinds.filter(Boolean);
    expect(first(true)).toEqual(["necrotic", "magic"]);
    expect(first(false)).not.toContain("necrotic");
    expect([last(true), last(false)]).toEqual([["cold", "magic"], ["cold", "magic"]]);
  });
  it("says what a hit takes as it's applied: a critical's own damage isn't multiplied, the other parts are", () => {
    const t = { way: "hurt", amount: 8, critical: { expression: "2d8+5", total: 21 }, more: [{ expression: "1d6", total: 3 }, { expression: "2", total: 2, once: true }], hits: [] } as unknown as Parameters<typeof hitAmount>[0];
    const hit = (h: object) => ({ token: "a", name: "A", res: 1, resName: "HP", ...h }) as Parameters<typeof hitAmount>[1];
    const crit = hit({ outcome: "crit", times: 2 });
    expect(hitParts(t, crit, "half").map(p => [p.amount, p.by])).toEqual([[21, 1], [3, 2], [2, 1]]);
    expect(hitAmount(t, crit, "half")).toBe(29);
    expect(hitAmount(t, hit({ outcome: "hit" }), "half")).toBe(13);
    expect(hitAmount({ ...t, critical: undefined } as unknown as typeof t, crit, "half")).toBe(24);                 // 8 × 2 + 3 × 2 + 2
    expect(hitAmount(t, hit({ outcome: "crit", times: 2, saved: true }), "half")).toBe(14);     // 10 + 3 + 1
    expect(hitAmount(t, hit({ factor: 0.5 }), "half")).toBe(6);                                 // 4 + 1 + 1
    const least = { ...t, hits: [hit({ outcome: "crit", times: 2, react: { name: "Durão", does: "half" } })] };
    expect(hitAmount(least, least.hits[0]!, "half")).toBe(14);
  });
  it("a critical only a hidden token took isn't told to players", () => {
    const at = (hidden: boolean) => ({ id: 1, result: { targeted: { way: "hurt", amount: 8, critical: { expression: "2d8", total: 9 }, hits: [{ token: "a", outcome: "hit" }, { token: "b", outcome: "crit", ...(hidden ? { hidden: true } : {}) }] } } }) as unknown as ChatMessage;
    expect(forPlayers(at(true)).result!.targeted).not.toHaveProperty("critical");
    expect(forPlayers(at(false)).result!.targeted!.critical).toMatchObject({ total: 9 });
  });
  it("writes a roll's dice in words", () => {
    const d20 = { kind: "dice", sign: 1, count: 2, sides: 20, keep: "kh1", rolls: [{ value: 15, kept: true }, { value: 4, kept: false }], subtotal: 15 } as const;
    const parts = [d20, { kind: "number", sign: -1, value: 3 }] as unknown as Parameters<typeof diceText>[0]["parts"];
    expect(diceText({ parts })).toBe("2d20kh1 (15, [4]) − 3");
    expect(diceText({ parts }, undefined, 1)).toBe("2d20kh1 (15…) − 3");
    expect(diceText({ parts: parts.slice(0, 1), math: true })).toBe("2d20kh1 (15, [4])");
  });
  it("a critical's effects go only on a critical, in place of a usual one of the same name", () => {
    const all = [{ name: "Prone", turns: null }, { name: "Bleeding", turns: "1" }, { name: "bleeding", turns: "1d4", crit: true }] as Parameters<typeof effectsOn>[0];
    expect(effectsOn(all, false).map(e => [e.name, e.turns])).toEqual([["Prone", null], ["Bleeding", "1"]]);
    expect(effectsOn(all, true).map(e => [e.name, e.turns])).toEqual([["Prone", null], ["bleeding", "1d4"]]);
  });
  it("cleans tags and exceptions, and loads an older system unchanged", () => {
    const old = cleanSystem({ targets: { types: ["slashing"], elements: ["fire"], rules: [{ name: "", kind: "resist", type: "fire", value: 50 }, { name: "Armor", kind: "reduce", types: [], by: "DR", value: 0 }] } }).targets;
    expect(old.tags).toEqual([]);
    expect(old.rules).toEqual([{ name: "", kind: "resist", types: ["fire"], value: 50 }, { name: "Armor", kind: "reduce", types: [], value: 0, by: "DR" }]);
    const now = cleanSystem({ targets: { types: ["slashing"], tags: ["magic", "melee"], rules: [{ name: "", kind: "reduce", types: ["MELEE"], except: ["magic", "melee", "silver"], value: 5, by: "DR + 2" }] } }).targets;
    expect(now.tags).toEqual(["magic", "melee"]);
    expect(now.rules[0]).toEqual({ name: "", kind: "reduce", types: ["melee"], except: ["magic"], value: 5, by: "DR + 2" });
  });
});
