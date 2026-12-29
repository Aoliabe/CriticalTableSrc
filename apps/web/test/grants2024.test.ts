// The D&D 2024 example, made step by step: what its classes, species, backgrounds and feats give.
import { describe, expect, it } from "vitest";
import { nextOf } from "../src/shared/sheet/grants";
import { exampleSystem } from "./filling";

const { library, raw, player } = exampleSystem("dnd5e-2024-system.json");
type Player = ReturnType<typeof player>;
const of = (p: Player, t: string) => p.sheet().sections.find(s => s.title === t)!.entries.map(e => e.label);

describe("a 2024 character", () => {
  it("is made from class, background and species", () => {
    const p = player(), cls = p.pick("Class features", "Cleric (class)");
    p.take(cls, 1, { Skills: ["Medicine", "History"], Cantrips: ["Light", "Guidance", "Sacred Flame"], "Prepared spells": ["Bless", "Cure Wounds", "Guiding Bolt", "Sanctuary"] });
    const back = p.pick("Feats", "Acolyte (background)");
    p.take(back, undefined, { "Ability scores: +2 and +1, or +1 each": ["Wisdom +1", "Wisdom +1", "Charisma +1"], Languages: ["Elvish", "Dwarvish"] });
    const kin = p.pick("Species traits", "Dwarf (species)");
    p.take(kin);
    expect([p.by("Class")!.value, p.by("Background")!.value, p.by("Species")!.value]).toEqual(["Cleric", "Acolyte", "Dwarf"]);
    expect([p.live("Wisdom"), p.live("Charisma"), p.live("Speed")].map(e => Number(e.value))).toEqual([12, 11, 30]);
    expect(p.by("Senses")!.value).toBe("Darkvision 120 ft.");
    expect(p.by("Languages")!.value).toBe("Common, Elvish, Dwarvish");
    for (const s of ["Medicine", "History", "Insight", "Religion"]) expect(p.by(s)!.parts!.filter(x => x.on).map(x => x.label), s).toEqual(["proficient"]);
    expect(of(p, "Level 1").sort()).toEqual(["Bless", "Cure Wounds", "Guiding Bolt", "Sanctuary"]);
    expect([Number(p.live("Slot 1").max), Number(p.live("Hit Dice").max), Number(p.live("Spellcasting").value)]).toEqual([2, 1, 1]);
    const feat = nextOf(p.sheet(), library, back, [p.by("Magic Initiate (Cleric)")!.id])[0]!;       // the background's feat asks in its turn
    p.take(feat.id, undefined, { Cantrips: ["Thaumaturgy", "Mending"], "Level 1 spell": ["Healing Word"] });
    expect(of(p, "Cantrips")).toHaveLength(5);
  });

  it("levels up with its subclass and the spells that brings", () => {
    const p = player(), cls = p.pick("Class features", "Cleric (class)");
    p.take(cls, 2);
    expect(p.by("Channel Divinity: Turn Undead")).toBeTruthy();
    p.take(cls, 3, { "Cleric Subclass": ["Life Domain (Cleric subclass)"] });
    const sub = nextOf(p.sheet(), library, cls, []).find(e => e.label === "Life Domain (Cleric subclass)")!;
    p.take(sub.id, 3);
    expect([...of(p, "Level 1"), ...of(p, "Level 2")].sort()).toEqual(["Aid", "Bless", "Cure Wounds", "Lesser Restoration"]);
    expect([1, 2, 3].map(n => Number(p.live(`Slot ${n}`).max))).toEqual([4, 2, 0]);
    p.take(cls, 4, { "Ability Score Improvement": ["Wisdom +1", "Wisdom +1"] });
    expect(Number(p.live("Wisdom").value)).toBe(12);
  });

  it("gives a warlock pact slots, invocations and what they bring", () => {
    const p = player(), cls = p.pick("Class features", "Warlock (class)");
    p.take(cls, 2);
    expect(Number(p.live("Pact slots").max)).toBe(2);
    expect(Number(p.live("Slot 1").max)).toBe(0);
    const c = p.offer(cls, 11);
    expect(c.picks.map(x => x.pick.title)).toContain("Mystic Arcanum");
  });

  it("grows a lineage with the character's level", () => {
    const p = player({ "Character/Level|value": "1" }), elf = p.pick("Species traits", "Elf (species)");
    p.take(elf, undefined, { "Elven Lineage": ["Elven Lineage: Drow"], "Keen Senses": ["Perception"] });
    const kin = p.by("Elven Lineage: Drow")!.id;
    p.take(kin, 1);
    expect([of(p, "Cantrips"), of(p, "Level 1")]).toEqual([["Dancing Lights"], []]);
    p.take(kin, 5);
    expect([of(p, "Level 1"), of(p, "Level 2")]).toEqual([["Faerie Fire"], ["Darkness"]]);
  });

  it("offers at every level what each class can take, up to level 20", () => {
    const wrong: string[] = [];
    for (const x of raw.actions.library.filter((y: any) => y.sort === "Class")) {
      const p = player(), cls = p.pick("Class features", x.label);
      p.take(cls, 20);
      expect(Number(p.live("Hit Dice").max), x.label).toBe(20);
      const subs = p.offer(cls, 20).picks.filter(k => k.pick.sort === `${x.label.replace(" (class)", "")} Subclass`);
      if (subs.length !== 1 || !subs[0]!.options.length) wrong.push(x.label);
    }
    expect(wrong).toEqual([]);
    const p = player(); p.take(p.pick("Class features", "Wizard (class)"), 20);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => Number(p.live(`Slot ${n}`).max))).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
  });
});
