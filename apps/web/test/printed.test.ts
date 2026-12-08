// What can be rolled on a sheet that's only printed.
import { describe, expect, it } from "vitest";
import { detect } from "../src/shared/sheet/detect";
import { detectPrinted } from "../src/shared/sheet/printed";
import { paragraphsOf, segmentsOf } from "../src/shared/sheet/text";
import type { SheetWord } from "../src/shared/sheet/types";

/** Text as it is in a PDF: 5 points a letter. */
const at = (text: string, x: number, y: number, font = "regular", h = 8): SheetWord => ({ page: 0, text, x, y, w: text.length * 5, h, font });
const found = (words: SheetWord[]) => detectPrinted(words).rollables.map(r => `${r.kind === "attack" ? "* " : ""}${r.label} = ${r.roll}${r.damage && r.kind === "attack" ? ` / ${r.damage}` : ""}${r.kind === "initiative" ? " !" : ""}`);

describe("text", () => {
  it("is put together from its pieces: cells apart, words together, paragraphs below each other", () => {
    const s = segmentsOf([at("one", 10, 100), at("two", 28, 100), at("far", 100, 100), at("BOLD", 120, 100, "bold")]);
    expect(s.map(x => x.text)).toEqual(["one two", "far BOLD"]);
    const p = paragraphsOf(segmentsOf([at("A first line", 10, 100), at("a second one", 18, 90), at("next column", 200, 95), at("far below", 10, 40)]));
    expect(p.map(x => x.text)).toEqual(["A first line\na second one", "next column", "far below"]);
  });
});

describe("numbers with their word", () => {
  it("left of them, above them, around them, or in front", () => {
    expect(found([at("PERCEPTION", 10, 300, "bold"), at("+7 (expert)", 90, 300)])).toEqual(["PERCEPTION = 1d20+7"]);
    expect(found([at("ACROBATICS", 10, 300, "bold"), at("ARCANA", 100, 300, "bold"), at("+7", 30, 286), at("\u20131", 110, 286)])).toEqual(["ACROBATICS = 1d20+7", "ARCANA = 1d20-1"]);
    expect(found([at("STRENGTH", 10, 300, "bold"), at("MODIFIER", 12, 292, "small", 6), at("14 (+2)", 30, 280)])).toEqual(["STRENGTH = 1d20+2"]);
    expect(found([at("Initiative: +3", 10, 300), at("Stealth +5 (2 dice)", 10, 250)])).toEqual(["Initiative = 1d20+3 !", "Stealth = 1d20+5"]);
    expect(found([at("LORE (OTHER; INT)", 10, 300, "bold"), at("+4", 30, 286)])).toEqual(["LORE (OTHER; INT) = 1d20+4"]);
    expect(found([at("SPELL", 10, 304), at("ROLL", 10, 296), at("+7", 60, 300)])).toEqual(["SPELL ROLL = 1d20+7"]);
    expect(found([at("AC WITH SHIELD", 10, 310, "bold"), at("RAISED", 25, 300, "bold"), at("+2", 35, 286)])).toEqual(["AC WITH SHIELD RAISED = 1d20+2"]);
  });
  it("in a list, behind what it is", () => {
    expect(found([at("Saving Throws", 10, 300, "bold"), at("Dex +5, Int \u20131;", 80, 300), at("Skills", 10, 290, "bold"), at("Deception +5, Sleight of", 45, 290), at("Hand +7*, Perception", 18, 280), at("+3", 18, 270), at("Tools", 10, 260, "bold"), at("+1 rope", 40, 260)]))
      .toEqual(["Saving Throws: Dex = 1d20+5", "Saving Throws: Int = 1d20-1", "Deception = 1d20+5", "Sleight of Hand = 1d20+7", "Perception = 1d20+3"]);
    expect(found([at("Skills", 10, 300, "bold"), at("Stealth +6", 45, 300), at("Languages", 10, 290, "bold"), at("Common", 60, 290)])).toEqual(["Stealth = 1d20+6"]);
    expect(found([at("Proficiencies (+2 proficiency bonus)", 10, 300), at("Spell Save: 13", 10, 290), at("Spell Attack Modifier: +5", 10, 280), at("Slots: 1st-level (2), 2nd-level (3), 3rd-level", 10, 270)])).toEqual(["Spell Attack Modifier = 1d20+5"]);
  });
  it("right of them when they stand in a column; a name that's there twice says its list", () => {
    const list = ["Strength", "Dexterity", "Wisdom"].flatMap((w, i) => [at(`+${i + 3}`, 100, 300 - i * 14, "filled"), at(w, 125, 300 - i * 14)]);
    expect(found([...list, at("SAVING THROWS", 105, 255, "bold", 6)])).toEqual(["Strength = 1d20+3", "Dexterity = 1d20+4", "Wisdom = 1d20+5"]);
    expect(found([...list, at("SAVING THROWS", 105, 255, "bold", 6), at("STRENGTH", 20, 300, "bold", 6), at("+1", 35, 280, "filled", 18)]))
      .toEqual(["SAVING THROWS: Strength = 1d20+3", "SAVING THROWS: Dexterity = 1d20+4", "STRENGTH = 1d20+1", "SAVING THROWS: Wisdom = 1d20+5"]);
    // so close that they seem one
    expect(found(["Acrobatics", "Arcana", "Athletics"].flatMap((w, i) => [at(`+${i}`, 100, 300 - i * 14, "filled"), at(w, 114, 300 - i * 14)]))).toEqual(["Acrobatics = 1d20", "Arcana = 1d20+1", "Athletics = 1d20+2"]);
  });
  it("below them, over a score, beside a text", () => {
    expect(found([at("+2", 100, 300, "filled", 18), at("INITIATIVE", 85, 284, "bold", 6)])).toEqual(["INITIATIVE = 1d20+2 !"]);
    expect(found([at("STR", 100, 300, "bold"), at("16", 102, 288), at("+3", 102, 274)])).toEqual(["STR = 1d20+3"]);
    const text = [0, 1, 2, 3].map(i => at("honing your art in the Underdark, you ma", -120, 306 - i * 11));
    expect(found([...text, at("STR", 100, 300, "bold"), at("8 (+0)", 96, 290), at("DEX", 150, 300, "bold"), at("10 (0)", 146, 290)])).toEqual(["STR = 1d20", "DEX = 1d20"]);
  });
  it("not what has no word, or stands in running text", () => {
    expect(found([at("+7", 30, 286)])).toEqual([]);
    expect(found([at("Your shield prevents you from taking some damage, and you gain a", 10, 300), at("+2 circumstance bonus to AC until the start of your next turn, or", 10, 290), at("+3", 10, 280)])).toEqual([]);
    expect(found([at("backpack, +1 staff, wayfinder", 10, 300), at("level -1 creature with 5-foot reach", 10, 250)])).toEqual([]);
  });
});

describe("attacks", () => {
  it("are a number to hit, followed by dice; also the next ones of the turn", () => {
    expect(found([at("[one-action] +1 longsword +12 [+7/+2] (versatile P), 1d8+4 slashing", 10, 300), at("[one-action] jaws +8 (finesse), 1d6\u20131 piercing plus 1d6 fire", 10, 290)])).toEqual([
      "* +1 longsword = 1d20+12 / 1d8+4", "* +1 longsword (+7) = 1d20+7 / 1d8+4", "* +1 longsword (+2) = 1d20+2 / 1d8+4", "+1 longsword damage = 1d8+4",
      "* jaws = 1d20+8 / 1d6-1+1d6", "jaws damage = 1d6-1+1d6",
    ]);
    expect(detectPrinted([at("longsword +12 [+7/+2], 1d8+4 slashing", 10, 300)]).rollables.map(r => [r.kind, r.of])).toEqual([["attack", undefined], ["attack", "longsword"], ["attack", "longsword"], ["damage", "longsword"]]);
    expect(found([at("sling +6 (propulsive, reload 1,", 10, 300), at("range 50 feet), 1d6+1 bludgeoning", 18, 290)])).toEqual(["* sling = 1d20+6 / 1d6+1", "sling damage = 1d6+1"]);
    expect(found([at("bomb +9 [+4/-1] (thrown 30 feet), see equipment", 10, 300)])).toEqual(["* bomb = 1d20+9"]);
  });
  it("may say it's to hit, and the damage after some more", () => {
    expect(found([at("Attack. You can attack once, using the following:", 10, 310), at("Dagger.", 10, 300, "bold"), at("Melee Weapon Attack:", 50, 300, "italic"), at("+5 to", 155, 300), at("hit, reach 5 ft., one target.", 10, 290), at("Hit: 1d4 + 3 piercing damage.", 10, 280),
      at("Fire bolt. Ranged Spell Attack: +7 to hit, one", 10, 270), at("target. Hit: 2d10 fire damage.", 10, 260)])).toEqual([
      "* Dagger = 1d20+5 / 1d4+3", "Dagger damage = 1d4+3", "* Fire bolt = 1d20+7 / 2d10", "Fire bolt damage = 2d10"]);
    expect(found([at("Claws. Melee Attack Roll: +6, reach 5 ft. Hit: 8 (1d10 + 3) slashing damage plus 3 (1d6)", 10, 300), at("fire damage, or 9 (1d12 + 3) with both", 10, 290)])).toEqual([
      "* Claws = 1d20+6 / 1d10+3+1d6", "Claws damage = 1d10+3+1d6", "Claws damage = 1d12+3"]);
    expect(found([at("Punhal: +4 para acertar, 1d4 de dano", 10, 300)])).toEqual(["* Punhal = 1d20+4 / 1d4", "Punhal damage = 1d4"]);
  });
  it("may stand in a table", () => {
    expect(found([at("NAME", 10, 310, "bold", 5), at("BONUS", 100, 310, "bold", 5), at("Handaxe", 10, 300), at("2", 48, 303, "regular", 4), at("+5", 100, 300), at("1D6+3 SLASHING", 140, 300)])).toEqual(["* Handaxe = 1d20+5 / 1d6+3", "Handaxe damage = 1d6+3"]);
  });
  it("not a bonus somewhere before dice in running text", () => {
    expect(found([at("You gain a +1 bonus to your next roll. The target takes 2d6 fire damage", 10, 300)])).toEqual(["fire damage = 2d6"]);
    expect(found([at("With a +2 status bonus to damage rolls against it you deal 1d6 more", 10, 300)])).toEqual(["more = 1d6"]);
  });
});

describe("dice in running text", () => {
  it("are called by their entry, and by what they are", () => {
    const entry = [at("Caustic Blast", 10, 300, "bold"), at("[two-actions]", 80, 300, "symbols"), at("(acid, cantrip) Effect You fling a glob", 150, 300), at("of acid. Creatures take 1d8 acid damage with a basic save; on a", 18, 290),
      at("critical failure it also takes 1d4 persistent acid damage.", 18, 280), at("Daze", 10, 270, "bold"), at("The jolt deals 2d6 mental damage to the target.", 35, 270)];
    expect(found(entry)).toEqual(["Caustic Blast: acid damage = 1d8", "Caustic Blast: persistent acid damage = 1d4", "Daze: mental damage = 2d6"]);
  });
  it("…by their title when only their properties are in bold, and by what the brackets say", () => {
    expect(found([at("Fire Bolt", 10, 320, "title", 11), at("Evocation cantrip", 10, 308, "italic"), at("Duration:", 10, 298, "bold"), at("Instantaneous, or a little more than that", 60, 298), at("the target takes 1d10 fire damage and burns for a while", 10, 288)])).toEqual(["Fire Bolt: fire damage = 1d10"]);
    expect(found([at("Armor Class 14", 10, 300), at("Hit Points 8 (Hit Dice 1d8)", 10, 290)])).toEqual(["Hit Dice = 1d8"]);
  });
  it("only written out with how many", () => {
    expect(found([at("Numbers shown next to this are added to a d20 roll, a d8 or 2d10", 10, 300)])).toEqual(["Roll = 2d10"]);
  });
});

describe("together with fields and corrections", () => {
  it("a place can be corrected, and what a field covers is the field's", () => {
    const words = [at("LUCK", 10, 300, "bold"), at("12", 60, 300), at("STEALTH", 10, 250, "bold"), at("+4", 60, 250)], { spots } = detectPrinted(words);
    const twelve = spots.find(s => s.text === "12")!, four = spots.find(s => s.text === "+4")!;
    expect(detect([], words, null).map(r => r.label)).toEqual(["STEALTH"]);
    expect(detect([], words, null, { [twelve.name]: { kind: "d20", label: "Luck" }, [four.name]: { kind: "none" } }).map(r => `${r.label} ${r.roll}`)).toEqual(["Luck 1d20+12"]);
    expect(detect([{ name: "f", page: 0, rect: [55, 245, 90, 262], text: "+4", uses: [] }], words, null).map(r => r.field.name)).toEqual(["f"]);
  });
});
