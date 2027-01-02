// The Pathfinder 2 example, made step by step: what its classes, ancestries, backgrounds and gear give.
import { describe, expect, it } from "vitest";
import { stepAim, withOptions } from "../src/shared/sheet/action";
import { nextOf } from "../src/shared/sheet/grants";
import { sheetWarnings } from "../src/shared/sheet/warnings";
import { exampleSystem } from "./filling";

const { library, raw, system, player } = exampleSystem("pathfinder2-system.json");
type Player = ReturnType<typeof player>;
const of = (p: Player, t: string) => p.sheet().sections.find(s => s.title === t)!.entries.map(e => e.label);
const num = (p: Player, ...l: string[]) => l.map(x => Number(p.live(x).value)), roll = (p: Player, ...l: string[]) => l.map(x => Number(p.live(x).roll));
const max = (p: Player, ...l: string[]) => l.map(x => Number(p.live(x).max));
const level = (p: Player, n: number) => p.put({ [`${p.by("Level")!.id}|value`]: String(n) });
const ranks = (p: Player, l: string) => p.by(l)!.parts!.filter(x => x.on).map(x => x.label);
const attack = (p: Player, l: string) => {
  const a = p.live(l).action!, st = a.steps.find(x => x.do === "atk") as { critDamage?: string };
  return { ...stepAim(st as never, a), crit: st.critDamage };
};

/** A human fighter who was a warrior. */
const fighter = () => {
  const p = player(), kin = p.pick("Ancestry and heritage", "Human (ancestry)");
  p.take(kin, 1, { "Ancestry boosts": ["STR +1", "DEX +1"], "Or a versatile heritage": ["Nephilim (heritage)"], "Ancestry feat": ["Natural Ambition"] });
  const back = p.pick("Ancestry and heritage", "Warrior (background)");
  p.take(back, undefined, { "Background boost": ["STR +1"], "Free boost (another attribute)": ["CON +1"] });
  const cls = p.pick("Class features", "Fighter (class)");
  p.take(cls, 1, { "Key attribute": ["STR +1"], "Attribute boosts": ["STR +1", "DEX +1", "CON +1", "WIS +1"], "Fighter's skill": ["Athletics"], Skills: ["Stealth", "Medicine", "Society"], "Fighter feat": ["Vicious Swing"] });
  return { p, kin, cls };
};

describe("the Pathfinder 2 example", () => {
  it("is read whole, without anything to warn about", () => {
    expect(library).toHaveLength(raw.actions.library.length);
    expect(system.effects).toHaveLength(raw.effects.length);
    for (const m of raw.models) expect(sheetWarnings(JSON.stringify(m.sheet)), m.title).toEqual([]);
  });

  it("adds a forceful, twin or jousting weapon's damage for each of its dice", () => {
    const each = (label: string) => raw.actions.library.find((x: { label: string }) => x.label === label).action.options.map((o: { perDie?: string }) => o.perDie);
    for (const w of ["Falchion", "Glaive", "Scimitar", "Elven curve blade", "Orc necksplitter"]) expect(each(w), w).toEqual(["1", "2"]);
    for (const w of ["Lance", "Sawtooth saber"]) expect(each(w), w).toEqual([undefined, undefined, "1"]);
    const { p } = fighter(), e = p.pick("Weapons", "Falchion"), a = p.live("Falchion").action!;
    expect(e).toBeTruthy();
    expect(stepAim(withOptions(a, [0, 1]).action.steps.find(s => s.do === "atk")!)!.dice).toBe(`${stepAim(a.steps.find(s => s.do === "atk")!)!.dice}+2`);
  });

  it("makes a character from ancestry, background and class", () => {
    const { p } = fighter();
    expect(["Ancestry", "Background", "Class", "Size"].map(x => p.by(x)!.value)).toEqual(["Human", "Warrior", "Fighter", "Medium"]);
    expect(num(p, "STR", "DEX", "CON", "INT", "WIS", "CHA")).toEqual([4, 2, 2, 0, 1, 0]);
    expect([...max(p, "HP"), ...num(p, "AC", "Speed", "Class DC")]).toEqual([20, 15, 25, 17]);
    expect(roll(p, "Fortitude", "Reflex", "Will", "Perception", "Athletics", "Intimidation")).toEqual([7, 7, 4, 6, 7, 3]);
    expect(ranks(p, "Fortitude")).toEqual(["trained", "expert"]);
    expect([of(p, "Class feats"), of(p, "Skill feats"), of(p, "General feats")]).toEqual([["Vicious Swing"], ["Intimidating Glare"], ["Shield Block"]]);
  });

  it("counts an ancestry's fixed boosts and flaw", () => {
    const p = player();
    p.take(p.pick("Ancestry and heritage", "Dwarf (ancestry)"), 1, { "Free ancestry boost": ["STR +1"] });
    expect(num(p, "STR", "DEX", "CON", "INT", "WIS", "CHA", "Ancestry HP", "Speed")).toEqual([1, 0, 1, 0, 1, -1, 10, 20]);
  });

  it("changes only numbers its sheet has", () => {
    const on = new Set<string>(raw.models[0].sheet.sections.flatMap((s: any) => s.entries.map((e: any) => e.label)));
    const lost = raw.actions.library.flatMap((x: any) => (x.grants?.steps ?? []).flatMap((st: any) =>
      [st.changes, ...(st.pick ?? []).filter((k: any) => k.does === "number").flatMap((k: any) => k.from)].filter(Boolean).join("\n").split("\n").filter(Boolean)
        .map((l: string) => l.replace(/( \(max\))? ?[+\-=].*$/, "")).filter((l: string) => l !== "Attributes" && !on.has(l)).map((l: string) => `${x.label}: ${l}`)));
    expect(lost).toEqual([]);
  });

  it("offers the ancestry's next feat once the class went up", () => {
    const { p, kin, cls } = fighter();
    expect(nextOf(p.sheet(), library, cls, []).map(e => e.id)).not.toContain(kin);
    level(p, 5);
    p.take(cls, 5);
    expect(nextOf(p.sheet(), library, cls, []).map(e => e.id)).toContain(kin);
    expect(p.offer(kin).picks.map(x => x.key)).toEqual(expect.arrayContaining([expect.stringMatching(/^5\|/)]));
    p.take(kin);
    expect(nextOf(p.sheet(), library, cls, []).map(e => e.id)).not.toContain(kin);
  });

  it("counts armor while it's worn, and runes", () => {
    const { p } = fighter(), a = p.pick("Armor", "Full plate"), r = p.pick("Weapons", "Rapier");
    expect(num(p, "AC", "Speed")).toEqual([19, 20]);
    p.put({ [`${a}|mods`]: "Armor potency +1\nResilient" });
    expect([...num(p, "AC"), ...roll(p, "Reflex")]).toEqual([20, 8]);
    p.put({ [`${a}|on`]: false });
    expect([...num(p, "AC", "Speed"), ...roll(p, "Reflex")]).toEqual([15, 25, 7]);
    // deadly: its die is added once to the doubled damage, and grows with the rune
    expect(attack(p, "Rapier")).toMatchObject({ hit: "+9", dice: "1d6+4", crit: "+1d8" });
    p.put({ [`${r}|mods`]: "Weapon potency +2\nGreater striking" });
    expect(attack(p, "Rapier")).toMatchObject({ hit: "+11", dice: "3d6+4", crit: "+2d8" });
  });

  it("gives a wizard the school's spells and slots, rank by rank", () => {
    const p = player();
    level(p, 5);
    const cls = p.pick("Class features", "Wizard (class)");
    p.take(cls, 5, { "Arcane school": ["School of Battle Magic"] });
    const school = p.by("School of Battle Magic")!.id;
    p.take(school, 5, { "Curriculum: 1st rank": ["Force Barrage", "Mystic Armor"] });
    expect(max(p, "Slot 1", "Slot 2", "Slot 3", "Slot 4", "Focus Points")).toEqual([4, 4, 3, 0, 1]);
    expect([of(p, "Rank 1"), of(p, "Rank 2"), of(p, "Focus spells")]).toEqual([["Force Barrage", "Mystic Armor"], ["Mist", "Resist Energy"], ["Force Bolt"]]);
    expect([p.by("Tradition")!.value, ...num(p, "Spell DC")]).toEqual(["Arcane", 18]);
  });

  // at level 20, no attributes but the class's fixed +1, and before what the subclass adds: HP; Fortitude, Reflex, Will, Perception; class DC, spell DC; slots of rank 1 and 10
  it.each([
    ["Bard", 160, [24, 24, 28, 26], 33, 39, [3, 1]], ["Cleric", 160, [22, 24, 27, 25], 33, 33, [3, 1]], ["Druid", 160, [24, 24, 27, 25], 33, 39, [3, 1]],
    ["Fighter", 200, [26, 26, 24, 26], 36, 10, [0, 0]], ["Ranger", 200, [26, 28, 24, 28], 36, 10, [0, 0]], ["Rogue", 160, [24, 28, 26, 28], 36, 10, [0, 0]],
    ["Witch", 120, [24, 24, 26, 24], 33, 39, [3, 1]], ["Wizard", 120, [24, 24, 26, 24], 33, 39, [3, 1]],
  ] as const)("takes a %s to level 20, always with something to pick from", (name, hp, saves, dc, spell, slots) => {
    const p = player();
    level(p, 20);
    const cls = p.pick("Class features", `${name} (class)`), o = p.offer(cls, 20);
    expect(o.picks.filter(x => x.pick.does !== "word" && x.options.length < (x.pick.n ?? 1)).map(x => x.key)).toEqual([]);
    p.take(cls, 20);
    expect(max(p, "HP")).toEqual([hp]);
    expect(roll(p, "Fortitude", "Reflex", "Will", "Perception")).toEqual(saves);
    expect([...num(p, "Class DC", "Spell DC"), ...max(p, "Slot 1", "Slot 10")]).toEqual([dc, spell, ...slots]);
  });
});
