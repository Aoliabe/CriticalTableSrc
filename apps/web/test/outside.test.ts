// Rolls from the Beyond20 extension, as its API describes them, in the table's own form.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { DEFAULT_SYSTEM, readSystemFile, type Resource, type System } from "@criticaltable/shared";
import { characterOf, fromBeyond20, tableDice } from "../src/sessionSrc/store/beyond20";
import { namedToken } from "../src/sessionSrc/store/integrations";
import { damageNamed, labelOf, missedBy, onTargets, saveNamed } from "../src/sessionSrc/store/outsideAttack";
import { conditionChanges, effectFor, resourcesOf } from "../src/sessionSrc/store/outsideToken";
import { saidOf } from "../src/sessionSrc/store/outside";

const d20 = (total: number, more: object = {}) => ({ formula: "1d20 + 7", parts: [], total, type: "to-hit", "critical-limit": 20, ...more });
// as the extension (2.21.0) sends it: a roll's `character` is only the name, and the whole of it is in `request`
const AENAN = { type: "Character", id: 77, name: "Aenan", ac: 17, hp: 31, "max-hp": 44, "temp-hp": 0, conditions: [], exhaustion: 0 };
const message = (more: object = {}, request: object = {}) => ({
  action: "rendered-roll", rendered: "fallback", title: "Longsword (+7)", character: "Aenan", whisper: 0, roll_info: [], attack_rolls: [d20(12)],
  damage_rolls: [["Slashing", { formula: "1d8 + 4", total: 9 }, 1]], request: { type: "attack", name: "Longsword", advantage: 0, character: AENAN, ...request }, ...more });

describe("Beyond20", () => {
  it("formulas become the table's, or none", () => {
    expect(["1d20 + 7 [Dex]", "2d6ro<=2+3", "1d20 + -1", "2d20kh1+5", "8"].map(tableDice)).toEqual(["1d20+7", "2d6r<=2+3", "1d20-1", "2d20kh1+5", "8"]);
    for (const no of ["floor(1d6/2)", "1d8*2", "", undefined, "{1d6,1d8}kh1"]) expect(tableDice(no)).toBeNull();
  });
  it("an attack: to hit, damage, and the critical's own dice", () => {
    expect(fromBeyond20(message({}, { "critical-damages": ["1d8"], "critical-damage-types": ["Slashing"], "critical-limit": 19 }))).toEqual({
      from: "Beyond20", name: "Aenan", title: "Longsword", attack: "Aenan|Longsword", rolls: [
        { kind: "hit", threat: 20, dice: "1d20+7" }, { kind: "damage", label: "Slashing", dice: "1d8+4" }, { kind: "critical", label: "Slashing", dice: "1d8" }] });
    // what its own d20 made critical isn't ours
    expect(fromBeyond20(message({ damage_rolls: [["Slashing", { formula: "1d8", total: 3 }, 1], ["Critical", { formula: "1d8", total: 5 }, 16]] }))!.rolls).toHaveLength(2);
  });
  it("advantage is one roll of two dice; two results shown are two rolls", () => {
    const two = [d20(9, { discarded: true }), d20(20)], dice = (m: object) => fromBeyond20(m)!.rolls!.filter(r => r.kind === "hit").map(r => r.dice);
    expect(dice(message({ attack_rolls: two }, { advantage: 3 }))).toEqual(["2d20kh1+7"]);
    expect(dice(message({ attack_rolls: two }, { advantage: 4 }))).toEqual(["2d20kl1+7"]);
    expect(dice(message({ attack_rolls: [...two, d20(3, { discarded: true })] }, { advantage: 6 }))).toEqual(["3d20kh1+7"]);
    expect(dice(message({ attack_rolls: [d20(9), d20(20)] }, { advantage: 1 }))).toEqual(["1d20+7", "1d20+7"]);
  });
  it("a skill is no attack; a spell card only says its name; anything else is nothing", () => {
    expect(fromBeyond20(message({ title: "Stealth(+7)", damage_rolls: [] }, { type: "skill" }))!.rolls).toEqual([{ dice: "1d20+7" }]);
    const card = fromBeyond20(message({ title: "Fireball", attack_rolls: [], damage_rolls: [], roll_info: [["Range", "150 ft"], ["Save", "DEX <b>15</b>"]] }, { type: "spell-card" }))!;
    expect(saidOf(card)).toBe("Aenan: Fireball — Save: DEX 15");
    for (const no of [null, 3, {}, { action: "roll" }]) expect(fromBeyond20(no)).toBeNull();
  });
  it("dice already rolled there keep their numbers, said as such", () => {
    const done = fromBeyond20(message({ rendered: undefined }))!;
    expect(done.rolls).toEqual([{ kind: "hit", threat: 20, total: 12, label: "1d20 + 7" }, { kind: "damage", total: 9, label: "Slashing · 1d8 + 4" }]);
    expect(saidOf(done)).toContain("1d20 + 7: 12\nSlashing · 1d8 + 4: 9");
    expect(saidOf(fromBeyond20(message())!)).toBe("");
  });
  it("whispers are secret; hidden names stay hidden", () => {
    expect(fromBeyond20(message({ whisper: 1 }))).toMatchObject({ secret: true });
    const hidden = fromBeyond20(message({ whisper: 3, roll_info: [["Save", "DEX 15"]] }))!;
    expect([hidden.name, hidden.title, hidden.note, hidden.secret]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it("text from elsewhere never becomes a command", () => expect(saidOf({ title: "/gm 1d20" })).toBe("gm 1d20"));
});

const res = (id: number, name: string, more: Partial<Resource> = {}): Resource => ({ id, name, color: "#fff", kind: "bar", ...more });
const RES = [res(1, "HP", { target: true }), res(2, "Temp HP", { target: true }), res(3, "AC", { kind: "value" }), res(4, "Força", { kind: "value" })];
const example = readSystemFile(readFileSync(new URL("../../../docs/examples/dnd5e-system.json", import.meta.url), "utf8"), "dnd5e-system.json")!;
const dnd: System = { ...DEFAULT_SYSTEM, ...example, targets: { ...DEFAULT_SYSTEM.targets, ...example.targets }, rolls: { ...DEFAULT_SYSTEM.rolls, ...example.rolls }, criticals: { ...DEFAULT_SYSTEM.criticals, ...example.criticals } };
const game = (more: object = {}) => ({ system: dnd, resources: RES, targets: ["t1", "t2"], words: { elsewhere: "(rolled on Beyond20)", critical: "Critical" }, ...more });

describe("what else Beyond20 tells of a roll", () => {
  it("a versatile weapon's two damages are never added up", () => {
    const d = fromBeyond20(message({ damage_rolls: [["One-Handed Damage", { formula: "1d8+4", total: 9 }, 1], ["Two-Handed Damage", { formula: "1d10+4", total: 10 }, 2]] }, { "damage-types": ["Slashing"] }))!;
    expect(d.rolls!.filter(r => r.kind === "damage").map(r => [r.dice, !!r.other])).toEqual([["1d8+4", false], ["1d10+4", true]]);
    expect((onTargets(d, game()) as any).roll).toMatchObject({ dice: "1d8+4", type: "slashing" });
    expect((onTargets(d, game()) as any).roll.more).toBeUndefined();
  });
  it("only the roll to hit: its damage goes along; only the damage: said as such", () => {
    const hit = fromBeyond20(message({ damage_rolls: [] }, { damages: ["1d8+4"], "damage-types": ["Slashing"], "critical-damages": ["1d8"], "critical-damage-types": ["Slashing"] }))!;
    expect(hit).toMatchObject({ part: "hit", later: [{ kind: "damage", dice: "1d8+4" }, { kind: "critical", dice: "1d8" }] });
    const hurt = fromBeyond20(message({ attack_rolls: [] }))!;
    expect(hurt).toMatchObject({ part: "damage", attack: hit.attack });
  });
  it("healing and saves", () => {
    expect(fromBeyond20(message({ attack_rolls: [], damage_rolls: [["Healing", { formula: "2d8+3", total: 9 }, 8]] }, { type: "spell-attack" }))).toMatchObject({ heal: true });
    expect(fromBeyond20(message({ attack_rolls: [] }, { type: "spell-attack", "save-ability": "Dex", "save-dc": 15 }))).toMatchObject({ save: { name: "Dex", dc: 15 } });
  });
  it("the character it's about", () => {
    const character = { type: "Character", id: 77, name: "Aenan Silverleaf", race: "Elf", classes: { Fighter: 5 }, ac: 17, level: 5, hp: 31, "max-hp": "44", "temp-hp": 5, exhaustion: 1, conditions: ["Prone", "Exhaustion"],
      abilities: [["Strength", "STR", 18, "+4"], ["Dexterity", "DEX", "12", "+1"]] };
    expect(characterOf({ action: "hp-update", character })).toEqual({ key: "77", name: "Aenan Silverleaf", hp: 31, maxHp: 44, tempHp: 5, conditions: ["Prone", "Exhaustion 1"],
      numbers: { ac: 17, level: 5, strength: 18, str: 18, dexterity: 12, dex: 12 }, about: "Elf, Fighter 5\nSTR 18 (+4) · DEX 12 (+1)" });
    expect(characterOf({ character: { type: "Monster", name: "Goblin", hp: 7 } })).toMatchObject({ monster: true, hp: 7, maxHp: 7 });
    for (const no of [null, {}, { character: { type: "spell", name: "Fireball" } }]) expect(characterOf(no)).toBeNull();
  });
  it("a roll tells of its character, and of a monster whose name is hidden from the others", () => {
    expect(characterOf(message())).toMatchObject({ key: "77", name: "Aenan", hp: 31, maxHp: 44, numbers: { ac: 17 } });
    expect(characterOf(message({ character: "???", whisper: 3 }, { character: { type: "Monster", name: "Goblin", hp: 7 } }))).toMatchObject({ name: "Goblin", monster: true });
    // a spell's own page: nobody rolls it
    const page = message({ title: "Fireball", character: "Fireball" }, { character: { type: "Spell", name: "Fireball" } });
    expect([characterOf(page), fromBeyond20(page)!.name]).toEqual([null, undefined]);
  });
});

describe("on the targets marked at the table", () => {
  const on = (d: object, more: object = {}) => onTargets(d as any, game(more)) as any;
  const attack = (request: object = {}, more: object = {}) => fromBeyond20(message(more, { "critical-damages": ["1d8"], "critical-damage-types": ["Slashing"], ...request }))!;
  it("an attack: its test, its damage by the table's types, and its own critical dice", () => {
    expect(on(attack()).roll).toMatchObject({ way: "hurt", attack: "1d20+7", dice: "1d8+4", type: "slashing", label: "Aenan: Longsword", targets: ["t1", "t2"], resources: [2, 1], cost: "free", crit: { dice: "1d8+4+1d8" } });
    expect(on(attack({}, { damage_rolls: [["Slashing", { formula: "1d8+4", total: 9 }, 1], ["Fire", { formula: "1d6", total: 2 }, 1]] })).roll.more).toEqual([{ dice: "1d6", kind: "fire", once: true }]);
  });
  it("advantage is said apart, to go with what's on each target", () => {
    const two = [d20(9, { discarded: true }), d20(20)];
    expect(on(attack({ advantage: 3 }, { attack_rolls: two })).roll).toMatchObject({ attack: "1d20+7", luck: { better: 1, worse: 0 } });
    expect(on(attack({ advantage: 4 }, { attack_rolls: two })).roll).toMatchObject({ attack: "1d20+7", luck: { better: 0, worse: 1 } });
  });
  it("dice rolled there keep their totals; a natural 1 there hits nobody, a natural 20 hits", () => {
    const there = (more: object) => attack({}, { rendered: undefined, attack_rolls: [d20(19, more)] });
    expect(on(there({})).roll).toMatchObject({ attack: "19", dice: "9", label: "Aenan: Longsword (rolled on Beyond20)" });
    expect(on(there({}))!.roll.crit).toBeUndefined();
    expect(on(there({ "critical-failure": true }))).toBeNull();
    const crit = on(there({ "critical-success": true })).roll;
    expect([crit.attack, crit.dice, crit.label]).toEqual([undefined, "9", "Aenan: Longsword (rolled on Beyond20) · Critical"]);
  });
  it("a save, by the targets' own roll or in the pop-up; a healing", () => {
    const fireball = fromBeyond20(message({ title: "Fireball", attack_rolls: [], damage_rolls: [["Fire", { formula: "8d6", total: 30 }, 1]] }, { type: "spell-attack", "save-ability": "Dex", "save-dc": 15 }))!;
    const by = (saveBy: string) => on(fireball, { system: { ...dnd, targets: { ...dnd.targets, saveBy } } });
    expect(by("targets").roll).toMatchObject({ dice: "8d6", save: { name: "Dexterity save", dc: 15 } });
    expect(by("targets").roll.attack).toBeUndefined();
    expect(by("roller").ask).toMatchObject({ way: "hurt", large: true, label: "Aenan: Fireball · Dexterity save 15", dice: "8d6", resist: { save: "Dexterity save", dc: "15" }, setup: { test: false, type: "fire" } });
    expect(on({ title: "Cure Wounds", heal: true, rolls: [{ kind: "damage", dice: "1d8+3" }] }).roll).toMatchObject({ way: "heal", dice: "1d8+3" });
  });
  it("nothing to do with targets: a check, no target, no resource to take from", () => {
    expect(on({ title: "Stealth", rolls: [{ dice: "1d20+7" }] })).toBeNull();
    expect(on(attack(), { targets: [] })).toBeNull();
    expect(on(attack(), { resources: [RES[2]] })).toBeNull();
  });
  it("finds the table's names for damage and saves, in Portuguese too", () => {
    expect([damageNamed("Fire", ["Corte", "Fogo"]), damageNamed("Slashing (Two-Hand)", ["Corte", "Fogo"]), damageNamed("Sneak Attack", ["Corte"])]).toEqual(["Fogo", "Corte", ""]);
    expect([saveNamed("Dex", ["Fortitude", "Destreza"]), saveNamed("Dexterity", ["Dexterity save"]), saveNamed("Dex", [])]).toEqual(["Destreza", "Dexterity save", "Dex"]);
  });
  it("those a roll to hit missed, for the damage that follows", () => {
    const label = labelOf(attack()), at = new Date().toISOString(), hits = [{ token: "t1", outcome: "miss" }, { token: "t2", outcome: "hit" }];
    const said = (more: object = {}, when = at) => [{ author: "me", at: when, result: { label, targeted: { attack: {}, noDamage: true, hits, ...more } } }] as any;
    expect(missedBy(said(), "me", label)).toEqual(["t1"]);
    expect(missedBy(said({ noDamage: undefined }), "me", label)).toEqual([]);
    expect(missedBy(said({}, "2020-01-01T00:00:00Z"), "me", label)).toEqual([]);
    expect(missedBy(said(), "someone", label)).toEqual([]);
  });
});

describe("a character's token", () => {
  it("its numbers fill in the resources with their names", () => {
    const c = { key: "77", name: "Aenan", hp: 31, maxHp: 44, tempHp: 5, numbers: { ac: 17, strength: 18, str: 18 } };
    expect(resourcesOf(c, RES)).toEqual({ 1: { v: 31, m: 44 }, 2: { v: 5, m: null }, 3: { v: 17, m: null }, 4: { v: 18, m: null } });
    expect(resourcesOf(c, [res(9, "Ferimentos", { target: true })])).toEqual({ 9: { v: 31, m: 44 } });
    expect(resourcesOf(c, [res(8, "Mana", { target: true }), res(9, "Ferimentos", { target: true })])).toEqual({});
  });
  it("conditions that came or went, by the table's own effects; others on it stay", () => {
    const effects = [{ name: "Caído" }, { name: "Poisoned" }];
    expect([effectFor("Prone", effects), effectFor("poisoned", effects), effectFor("Exhaustion 2", effects)]).toEqual(["Caído", "Poisoned", "Exhaustion 2"]);
    expect(conditionChanges(["Prone"], ["Poisoned"], effects, [{ id: "a", name: "Caído" }, { id: "b", name: "Bless" }])).toEqual({ add: ["Poisoned"], remove: ["a"] });
    expect(conditionChanges(["Prone"], ["Prone"], effects, [{ id: "a", name: "Caído" }])).toEqual({ add: [], remove: [] });
  });
  it("the token with its name, or part of it; none when it could be two", () => {
    const t = (id: string, name: string) => ({ id, name });
    expect(namedToken("Aenan Silverleaf", [t("1", "Aenan"), t("2", "Goblin")])?.id).toBe("1");
    expect(namedToken("aénan", [t("1", "Aenan"), t("2", "Aenan the Second")])?.id).toBe("1");
    expect(namedToken("Goblin", [t("1", "Goblin"), t("2", "Goblin")])).toBeUndefined();
    expect(namedToken("Ann", [t("1", "Annabel")])).toBeUndefined();
  });
});

describe("the characters heard", () => {
  it("are still known after a reload, at their own table; monsters aren't", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    const load = async (sessionId: string) => {
      vi.resetModules();
      const { table } = await import("../src/sessionSrc/store/tableStore"), all = await import("../src/sessionSrc/store/integrations");
      table.setState({ sessionId });
      all.atTable();
      return { ...all, names: () => Object.values(all.integrations.getState().characters).map(c => c.name) };
    };
    try {
      const first = await load("one");
      first.meet({ key: "77", name: "Aenan", hp: 31, numbers: { ac: 17 } });
      first.meet({ key: "g", name: "Goblin", monster: true });
      first.meet({ key: "77", name: "Aenan", hp: 20 });
      expect(first.names().sort()).toEqual(["Aenan", "Goblin"]);
      const again = await load("one");
      expect(again.integrations.getState().characters).toEqual({ 77: { key: "77", name: "Aenan", hp: 20, numbers: { ac: 17 }, at: expect.any(Number) } });
      // only the last ones heard: D&D Beyond's ids are numbers, which an object puts in their own order
      const now = vi.spyOn(Date, "now");
      for (let i = 0; i < 25; i++) { now.mockReturnValue(9e12 + i); again.meet({ key: String(500 - i), name: `Hero ${i}` }); }
      now.mockRestore();
      expect((await load("one")).names().sort()).toEqual(Array.from({ length: 20 }, (_, i) => `Hero ${i + 5}`).sort());
      expect((await load("two")).names()).toEqual([]);
    } finally { vi.unstubAllGlobals(); }
  });
});
