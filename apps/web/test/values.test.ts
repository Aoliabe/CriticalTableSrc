// What a sheet says about the table's resources.
import { describe, expect, it } from "vitest";
import type { SheetField, SheetWord } from "../src/shared/sheet/types";
import { callsFor, fieldOf, valueOf } from "../src/shared/sheet/values";

const field = (name: string, text: string, rect: SheetField["rect"] = [0, 0, 20, 10], uses: string[] = [], page = 0): SheetField => ({ name, text, rect, uses, page });
const word = (text: string, x: number, y: number, page = 0): SheetWord => ({ page, text, x, y, w: text.length * 5, h: 8, font: "a" });
const bar = (name: string, fields: SheetField[], words: SheetWord[] = []) => valueOf({ name, kind: "bar" }, fields, words);
const one = (name: string, fields: SheetField[], words: SheetWord[] = []) => valueOf({ name, kind: "value" }, fields, words)?.v ?? null;

describe("fields, by their names", () => {
  it.each([
    ["Tormenta 20", [field("PV", "54"), field("Pontos de Vida atuais", "40")], { v: 40, m: 54 }],
    ["another", [field("vidaMax", "36"), field("vidaAtual", "30")], { v: 30, m: 36 }],
    ["and another", [field("PVs Totais", "15"), field("PVs Atuais", "1")], { v: 1, m: 15 }],
    ["D&D", [field("HPMax", "28"), field("HPCurrent", "20"), field("HPTemp", "5"), field("HDTotal", "3")], { v: 20, m: 28 }],
    ["only the most", [field("HPMax", "28"), field("HPCurrent", "")], { v: 28, m: 28 }],
    ["both in one", [field("HP", "12/30")], { v: 12, m: 30 }],
  ])("%s", (_name, fields, found) => {
    for (const name of ["HP", "PV", "Vida", "Hit Points"]) expect(bar(name, fields)).toEqual(found);
  });
  it("not those that are about something else, and not when they're blank", () => {
    expect(bar("HP", [field("HPTemp", "5"), field("PV por nível", "4"), field("Hit Dice", "3")])).toBeNull();
    expect(bar("HP", [field("PV", "0"), field("Pontos de Vida atuais", "0")])).toBeNull();
    expect(one("AC", [field("defesa1", "7"), field("modDef", "3"), field("defesaOutros", "1")])).toBeNull();
  });
  it("totals, and whatever the table calls it", () => {
    for (const name of ["Defesa", "AC", "CA", "Armor Class", "defense"]) expect(one(name, [field("DefOutros", "1"), field("DefTot", "17", [0, 0, 20, 10], ["a", "b"])])).toBe(17);
    expect(one("Energy", [field("EnergyTotal", "9")])).toBe(9);
    expect(bar("Ki", [field("Ki Max", "4"), field("Ki Current", "3")])).toEqual({ v: 3, m: 4 });
    expect(one("Speed", [field("Desloc", "9m/12m")])).toBe(9);
    expect(one("Speed", [field("Desloc", "7,5 m")])).toBe(7.5);
    expect(one("Courage", [field("HP", "3")])).toBeNull();
  });
});

describe("the words printed beside them", () => {
  it("a field with a name that says nothing, under its word", () => {
    expect(one("Defesa", [field("Texto13", "23", [367, 316, 407, 352], ["a", "b"]), field("defesaOutros", "1", [513, 327, 527, 342])], [word("DEFESA", 372, 354)])).toBe(23);
  });
  it("a number beside, under or over its word, when there's nothing to fill in", () => {
    expect(one("AC", [], [word("ARMOR CLASS", 179, 560), word("20*", 200, 541)])).toBe(20);
    expect(one("Speed", [], [word("SPEED", 44, 701), word("25 FEET", 84, 701)])).toBe(25);
    expect(one("Speed", [], [word("SPEED", 359, 633), word("30", 365, 648)])).toBe(30);
    expect(bar("PV", [], [word("CURRENT HIT POINTS", 55, 529), word("MAX HIT POINTS", 175, 529), word("58", 200, 512)])).toEqual({ v: 58, m: 58 });
    expect(one("AC", [], [word("MAX HIT POINTS", 45, 529), word("ARMOR CLASS", 120, 529), word("19", 70, 512), word("18", 142, 512)])).toBe(18);
  });
  it.each(["Armor Class 19", "Armor Class: 19 (plate)", "AC 19", "Armor Class 19 or 21 (shield)"])("%s", text => {
    expect(one("Defense", [], [word(text, 20, 600)])).toBe(19);
  });
  it("not in running text, and not what only sounds like it", () => {
    for (const text of ["Temporary Hit Points 5", "Hit Point Dice 3", "you regain 8 hit points when you finish a short rest there", "hit points 8 at the end of the short rest"]) expect(bar("HP", [], [word(text, 20, 600)]), text).toBeNull();
  });
});

it("how it may be called", () => {
  expect(callsFor("Pontos de Vida")).toContain("hp");
  expect(callsFor("Sanidade")).toContain("sanity");
  expect(callsFor("Rages")).toEqual(["rages", "rage"]);
  expect(callsFor("★")).toEqual([]);
});

describe("where a bar goes back into its sheet", () => {
  const at = (name: string, fields: SheetField[], words: SheetWord[] = []) => fieldOf({ name, kind: "bar" }, fields, words)?.name ?? null;
  it("the field named for what it is now, or the plain one beside the most", () => {
    expect(at("HP", [field("HPMax", "28"), field("HPCurrent", "20"), field("HPTemp", "5")])).toBe("HPCurrent");
    expect(at("PV", [field("PV", "54"), field("Pontos de Vida atuais", "")])).toBe("Pontos de Vida atuais");
    expect(at("HP", [field("HP Max", "30"), field("HP", "12")])).toBe("HP");
  });
  it("nowhere when it isn't plain", () => {
    expect(at("HP", [field("HP", "12/30")])).toBeNull();                         // both in one
    expect(at("HP", [field("HP", "30")])).toBeNull();                            // the most, or now?
    expect(at("HP", [field("HPMax", "28"), field("HPCurrent", "20", [0, 0, 20, 10], ["a"])])).toBeNull();   // a formula
    expect(fieldOf({ name: "AC", kind: "value" }, [field("AC", "15")], [])).toBeNull();
  });
});
