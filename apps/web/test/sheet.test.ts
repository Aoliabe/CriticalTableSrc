// What can be rolled on a fillable sheet.
import { describe, expect, it } from "vitest";
import type { Marks } from "@criticaltable/shared";
import { criticalOf, d20, detect, diceOf, modelOf, numberOf } from "../src/shared/sheet/detect";
import { namesIn } from "../src/shared/sheet/read";
import { TORMENTA20 } from "../src/shared/sheet/tormenta20";
import type { SheetField, SheetWord } from "../src/shared/sheet/types";

const field = (name: string, x: number, y: number, text: string, uses: string[] = [], w = 20): SheetField => ({ name, page: 0, rect: [x, y, x + w, y + 10], text, uses });
const word = (text: string, x: number, y: number): SheetWord => ({ page: 0, text, x, y: y + 2, w: 40, h: 8 });
/** What it found, in short: "label = roll". */
const found = (fields: SheetField[], words: SheetWord[] = [], marks?: Marks) =>
  Object.fromEntries(detect(fields, words, TORMENTA20, marks).map(r => [r.field.name, `${r.label} = ${r.roll}${r.damage ? ` / ${r.damage} (${r.threat}/x${r.times})` : ""}${r.kind === "initiative" ? " !" : ""}`]));
/** A skill's line: total, half level, training. */
const line = (name: string, y: number, total: string) => [field(name, 100, y, total, ["nivel", `${name}T`]), field(`${name}T`, 140, y, "2", ["nivel", "check"]), field(`${name}O`, 160, y, "0")];

describe("what's written", () => {
  it("dice", () => {
    expect(["1d20+7", "d20 + 4", "2D6", "1d6 +4 ", "1d8+1d4-1", "+1d6"].map(diceOf)).toEqual(["1d20+7", "1d20+4", "2d6", "1d6+4", "1d8+1d4-1", "1d6"]);
    expect(["", "7", "19/2", "Reflexos CD 16", "1d8 fogo", "d"].map(diceOf)).toEqual(Array(6).fill(null));
  });
  it("numbers and criticals", () => {
    expect(["7", " +3", "-4", "\u22122", "- 1", "", "-", "ND", "1.5", "9m"].map(numberOf)).toEqual([7, 3, -4, -2, -1, null, null, null, null, null]);
    expect([d20(0), d20(5), d20(-2)]).toEqual(["1d20", "1d20+5", "1d20-2"]);
    expect(["19/2", "x2", "18/x3", "19", "18-20/x2", "×3", "20/2"].map(criticalOf)).toEqual(
      [[19, 2], [20, 2], [18, 3], [19, 2], [18, 2], [20, 3], [20, 2]].map(([threat, times]) => ({ threat, times })));
    expect(["", "-", "P", "curto", "99/2"].map(criticalOf)).toEqual(Array(5).fill(null));
  });
});

describe("skills", () => {
  const words = [word("Luta", 20, 100), word("INICIATIVA", 20, 80), word("Percepção✠", 20, 60), word("Misticismo", 20, 40), word("Luta armada e outras coisas", 20, 20)];
  it("are the results beside their printed names, not the parts they're made of", () => {
    const fields = [...line("total1", 100, "10"), ...line("total2", 80, "-1"), ...line("total3", 60, "0"), ...line("total4", 40, "ND"), ...line("x", 20, "3")];
    expect(found(fields, words)).toEqual({ total1: "Luta = 1d20+10", total2: "Iniciativa = 1d20-1 !", total3: "Percepção = 1d20", x: "Luta armada e outras coisas = 1d20+3" });
  });
  it("may be read from the fields' names, if many agree", () => {
    const names = ["PerAcroTot", "PerAtleTot", "PerCuraTot", "PerDiplTot", "PerFortTot", "PerGuerTot", "PerLutaTot", "PerPercTot", "PerVontTot"];
    const fields = names.flatMap((n, i) => line(n, 300 - i * 20, "4"));
    expect(Object.values(found(fields))).toEqual(["Acrobacia", "Atletismo", "Cura", "Diplomacia", "Fortitude", "Guerra", "Luta", "Percepção", "Vontade"].map(s => `${s} = 1d20+4`));
    // a few: results in a column, called as their fields are
    expect(Object.values(found(fields.slice(0, 15)))).toEqual(["Acro", "Atle", "Cura", "Dipl", "Fort"].map(s => `${s} = 1d20+4`));
    expect(found(fields.slice(0, 12))).toEqual({});
  });
  it("attributes too, the modifier rather than the score", () => {
    const fields = ["For", "Des", "Con", "Int", "Sab", "Car"].flatMap((a, i) => [field(a, 30 * i, 0, "14"), field(`Mod${a}`, 30 * i, 30, "2")]);
    expect(Object.keys(found(fields))).toEqual(["ModFor", "ModDes", "ModCon", "ModInt", "ModSab", "ModCar"]);
    expect(found(fields).ModDes).toBe("Destreza = 1d20+2");
  });
});

describe("attacks", () => {
  const row = (n: number, y: number, name: string, hit: string, damage: string, crit: string) =>
    [field(`ataque${n}`, 10, y, name, [], 60), field(`tAtak${n}`, 80, y, hit), field(`dano${n}`, 110, y, damage, [], 30), field(`critico${n}`, 150, y, crit), field(`tipo${n}`, 180, y, "P")];
  it("are put together from their line", () => {
    const f = found([...row(1, 100, "Espada", "7", "1d6 + 4", "18/x3"), ...row(2, 80, "Arco", "1d20+5", "1d8", ""), ...row(3, 60, "Derrubar", "d20+6", "0", "0"), ...row(4, 40, "Sopro", "Reflexos CD 16", "2d6", "-"), ...row(5, 20, "", "", "", "")]);
    expect(f).toEqual({
      tAtak1: "Espada = 1d20+7 / 1d6+4 (18/x3)", ataque1: "Espada = 1d20+7 / 1d6+4 (18/x3)", dano1: "Espada damage = 1d6+4",
      tAtak2: "Arco = 1d20+5 / 1d8 (20/x2)", ataque2: "Arco = 1d20+5 / 1d8 (20/x2)", dano2: "Arco damage = 1d8",
      tAtak3: "Derrubar = 1d20+6", ataque3: "Derrubar = 1d20+6", dano4: "Sopro = 2d6",
    });
  });
  it("their damage knows whose it is; dice with nothing to hit are only dice", () => {
    const r = detect([...row(1, 100, "Espada", "7", "1d6 + 4", "18/x3"), ...row(4, 40, "Sopro", "Reflexos CD 16", "2d6", "-")], [], TORMENTA20);
    expect(r.filter(x => x.kind !== "attack").map(x => [x.field.name, x.kind, x.of])).toEqual([["dano1", "damage", "Espada"], ["dano4", "roll", undefined]]);
  });
  it("other dice are rolled as they are", () => {
    expect(found([field("Cura_magica", 100, 10, "2d8+2")], [word("Poção", 60, 10)])).toEqual({ Cura_magica: "Poção = 2d8+2" });
    expect(found([field("Cura_magica", 100, 10, "2d8+2")])).toEqual({ Cura_magica: "Cura magica = 2d8+2" });
  });
});

describe("corrections", () => {
  it("come first, also where nothing was found", () => {
    const fields = [...line("total1", 100, "10"), field("sorte", 200, 40, "3"), field("bonus", 100, 10, "9"), field("ferida", 130, 10, "1d4"), field("margem", 160, 10, "19")];
    const marks: Marks = { total1: { kind: "none" }, sorte: { kind: "d20", label: "Sorte" }, bonus: { kind: "hit", label: "Faca" }, ferida: { kind: "damage" }, margem: { kind: "critical" } };
    expect(found(fields, [word("Luta", 20, 100)], marks)).toEqual({ sorte: "Sorte = 1d20+3", bonus: "Faca = 1d20+9 / 1d4 (19/x2)", ferida: "Faca damage = 1d4" });
    expect(found([field("ini", 0, 0, "4")], [], { ini: { kind: "initiative", label: "Ini" } })).toEqual({ ini: "Ini = 1d20+4 !" });
    expect(found([field("x", 0, 0, "words")], [], { x: { kind: "d20" } })).toEqual({});
  });
});

describe("without a game's words", () => {
  it("results in a column are found all the same, and named by what's printed", () => {
    const names = ["Sword fighting", "Riding", "Lockpicking", "Lore", "Initiative"];
    const fields = names.flatMap((_, i) => line(`t${i}`, 300 - i * 20, String(i)));
    const r = detect(fields, names.map((n, i) => word(n, 20, 300 - i * 20)), null);
    expect(r.map(x => `${x.label} ${x.roll} ${x.kind}`)).toEqual(["Sword fighting 1d20 roll", "Riding 1d20+1 roll", "Lockpicking 1d20+2 roll", "Lore 1d20+3 roll", "Initiative 1d20+4 initiative"]);
  });
});

describe("a model", () => {
  it("is its fields, in any order and whatever they hold", async () => {
    expect(await modelOf(["b", "a", "b"])).toBe(await modelOf(["a", "b"]));
    expect(await modelOf(["a"])).not.toBe(await modelOf(["a", "b"]));
    expect([await modelOf([]), (await modelOf(["a"]))!.length]).toEqual([null, 64]);
  });
  it("formulas tell which fields they use", () => {
    expect(namesIn('var x = this.getField("A").value + this.getField(\'B c\').value; AFSimple_Calculate("SUM", new Array ("D.1", "E"));')).toEqual(expect.arrayContaining(["A", "B c", "D.1", "E"]));
  });
});

describe("a form that adds up nothing", () => {
  it("is read as if it were printed", () => {
    const words = [word("Strength", 130, 300), word("Dexterity", 130, 286), word("Wisdom", 130, 272), word("Charisma", 130, 258), word("Arcana (Int)", 130, 244), word("Stealth (Dex)", 130, 230), word("Coins", 20, 100)];
    const list = words.slice(0, 6).map((w, i) => field(`f${i}`, 105, w.y - 2, i === 1 ? "-1" : String(i), [], 14));
    expect(found([...list, field("money", 300, 100, "7")], words)).toEqual({
      f0: "Strength = 1d20", f1: "Dexterity = 1d20-1", f2: "Wisdom = 1d20+2", f3: "Charisma = 1d20+3", f4: "Arcana (Int) = 1d20+4", f5: "Stealth (Dex) = 1d20+5" });
    expect(found([field("CONmod", 300, 100, "2"), field("SpellAtkBonus", 300, 300, "+5"), field("AC", 10, 10, "15")])).toEqual({ CONmod: "CON = 1d20+2", SpellAtkBonus: "Spell Atk = 1d20+5" });
  });
  it("has attacks, with the kind of damage in the same field", () => {
    expect(found([field("Wpn Name", 10, 100, "Longsword", [], 60), field("Wpn1 AtkBonus", 80, 100, "+5"), field("Wpn1 Damage", 120, 100, "1d8+3 slashing", [], 60)])).toMatchObject({ "Wpn1 AtkBonus": "Longsword = 1d20+5 / 1d8+3 (20/x2)", "Wpn1 Damage": "Longsword damage = 1d8+3" });
  });
});
