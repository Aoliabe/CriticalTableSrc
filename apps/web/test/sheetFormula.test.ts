import { describe, expect, it } from "vitest";
import { FormulaError, calc, sumText } from "../src/shared/sheet/formula";
import { cleanSheet, entryNamed, liveSheet, numberOnSheet, useParts } from "../src/shared/sheet/json";
import { aimedRoll } from "@criticaltable/shared";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { emptySheet } from "../src/shared/sheet/emptySheet";

const vars: Record<string, number> = { "nível": 9, destreza: 3, luta: 12, "ataque corpo a corpo": 7 };
const look = (ref: string) => { const v = vars[ref.toLowerCase()]; if (v === undefined) throw new FormulaError("name", ref); return v; };
const run = (f: string, signed = false) => sumText(calc(f, look), signed);

describe("sheet formulas", () => {
  it("works out numbers, names and functions", () => {
    expect(run("10+floor(%Nível/2)+%Destreza+4")).toBe("21");
    expect(run("=max(1, %Destreza*2) - ceil(1.2)")).toBe("4");
    expect(run("%{Ataque corpo a corpo}+2", true)).toBe("+9");
    expect(run("-%Destreza", true)).toBe("-3");
  });
  it("picks the n-th of a list", () => {
    expect(run("pick(2, 1, 3, 6)")).toBe("3");
    expect(run("pick(%Destreza, 1, 3, 6)")).toBe("6");
    expect(() => run("pick(4, 1, 3, 6)")).toThrow(FormulaError);
    expect(() => run("pick(1)")).toThrow(FormulaError);
  });

  it("keeps dice, added and multiplied by numbers", () => {
    expect(run("1d20+%Luta")).toBe("1d20+12");
    expect(run("2*(1d6+1)+d6")).toBe("3d6+2");
    expect(run("1d8-%Luta")).toBe("1d8-12");
  });
  it("refuses what isn't a formula", () => {
    for (const bad of ["1d6*1d6", "floor(1d6)", "1d6/2", "2+", "alert(1)", "%Nada+1", "1/0"])
      expect(() => run(bad), bad).toThrow(FormulaError);
  });
});

const sheet = (entries: object[]) => cleanSheet({ name: "Ana", sections: [{ title: "S", entries }] });

describe("formulas on a JSON sheet", () => {
  it("fills values, rolls, damage and max from other entries, in any order", () => {
    const s = sheet([
      { label: "Defesa", value: "=10+floor(%Nível/2)+%DES+4" },
      { label: "Acrobacia", parts: [{ label: "DES", of: "Destreza" }, { label: "½ nível", value: 4 }] },
      { label: "Espada", kind: "attack", roll: "+%Luta+2", damage: "1d8+%{Força}" },
      { label: "PV", value: 30, max: "=%Constituicao*4+%Nível" },
      { label: "Nível", value: 9 }, { label: "Destreza", value: 3 }, { label: "Luta", roll: "=%Força+5" },
      { label: "Força", value: 2 }, { label: "Constituição", value: 2 },
    ]);
    expect(entryNamed(s, "Defesa")!.value).toBe(21);
    expect(entryNamed(s, "Acrobacia")!.roll).toBe("+7");
    expect(entryNamed(s, "Luta")!.roll).toBe("+7");
    expect(entryNamed(s, "Espada")).toMatchObject({ roll: "+9", damage: "1d8+2", formulas: { roll: "+%Luta+2" } });
    expect(entryNamed(s, "PV")!.max).toBe(17);
    expect(numberOnSheet(s, "luta")).toBe(7);
    expect(numberOnSheet(s, "DES")).toBe(3);
  });
  it("marks a loop or a missing name instead of hanging", () => {
    const s = sheet([{ label: "A", value: "=%B+1" }, { label: "B", value: "=%A+1" }, { label: "C", roll: "+%Nada" }]);
    expect(entryNamed(s, "A")!.value).toBe("?");
    expect(entryNamed(s, "B")!.wrong).toMatchObject({ why: "loop" });
    expect(entryNamed(s, "C")).toMatchObject({ wrong: { why: "name", ref: "Nada" } });
    expect(entryNamed(s, "C")!.roll).toBeUndefined();
  });
  it("keeps formulas through a character's changes, and drops one typed over", () => {
    const s = sheet([{ label: "Defesa", value: "=10+%Destreza" }, { label: "Destreza", value: 3 }]);
    const a = withEdits(s, { "S/Destreza|value": "5" });
    expect(entryNamed(a, "Defesa")!.value).toBe(15);
    const b = withEdits(s, { "S/Defesa|value": "18" });
    expect(entryNamed(b, "Defesa")).toMatchObject({ value: "18" });
    expect(entryNamed(b, "Defesa")!.formulas).toBeUndefined();
  });
  it("keeps formulas on a model sheet", () => {
    const s = sheet([{ label: "Defesa", value: "=10+%Destreza" }, { label: "Destreza", value: 3 }]);
    const model = cleanSheet(emptySheet(s, "Modelo", new Set([0])));
    expect(entryNamed(model, "Defesa")!.value).toBe(10);
  });

  it("adds what items and abilities give, in any section; an empty one gives 0", () => {
    const s = cleanSheet({ name: "N", sections: [
      { title: "Atributos", entries: [{ label: "Nível", value: 4 }, { label: "Defesa", value: '=10+floor(%Nível/2)+%Armadura+%"Proficiência em armadura leve"+%Brinco' }] },
      { title: "Equipamento", entries: [{ label: "Armadura", value: "4", text: "Couro batido" }, { label: "Brinco", value: "" }, { label: "Capa", value: "vermelha" }] },
      { title: "Habilidades", entries: [{ label: "Proficiência em armadura leve", value: 2 }, { label: "Bloqueio", value: "=%Capa" }] }] });
    expect(entryNamed(s, "Defesa")!.value).toBe(18);
    expect(entryNamed(s, "Bloqueio")!.wrong).toEqual({ field: "value", why: "number", ref: "Capa" });
    expect(numberOnSheet(s, "Brinco")).toBe(0);
  });
  it("of two called the same, the one that holds a number", () => {
    const s = cleanSheet({ name: "N", sections: [
      { title: "Defesa", entries: [{ label: "Armadura completa", value: "" }, { label: "Defesa", value: "=%{Armadura completa}" }] },
      { title: "Equipamento", entries: [{ label: "Armadura completa", value: 11 }] }] });
    expect(entryNamed(s, "Defesa")!.value).toBe(11);
  });
});

describe("effects on the sheet", () => {
  const base = () => cleanSheet({ format: "criticaltable-sheet", name: "G", sections: [{ title: "A", entries: [
    { label: "Força", value: 4 }, { label: "Agilidade", value: 5 }, { label: "Luta", roll: "+3" },
    { label: "Defesa", value: "=5+%Agilidade" }, { label: "Golpe", kind: "attack", roll: "+%Luta", damage: "1d6+%Força" },
    { label: "PV", value: 20, max: 20 },
  ] }] });
  it("changes numbers, and the formulas that use them, on a copy", () => {
    const sheet = base();
    const { sheet: live, felt } = liveSheet(sheet, [
      { ref: "agilidade", part: "value", name: "Lento", n: -2 }, { ref: "Luta", part: "value", name: "Bênção", n: 1 },
      { ref: "Defesa", part: "value", name: "Enfraquecido", n: -1 }, { ref: "PV", part: "max", name: "Vigor", n: 5 },
    ]);
    expect(entryNamed(sheet, "Defesa")!.value).toBe(10);                 // the base stays
    const def = entryNamed(live, "Defesa")!;
    expect(def.value).toBe(7);                                           // 5 + (5-2) - 1
    expect(felt.get(def)).toMatchObject({ through: ["Lento"], base: { value: 10 } });
    expect(entryNamed(live, "Luta")!.roll).toBe("+3");                   // a roll alone joins the effect when rolled
    const golpe = entryNamed(live, "Golpe")!;
    expect(golpe.roll).toBe("+4");                                       // … but formulas see it
    expect(golpe.damage).toBe("1d6+4");
    expect(entryNamed(live, "PV")).toMatchObject({ value: 20, max: 25 });
  });
  it("is the sheet itself with no effects", () => {
    const sheet = base();
    expect(liveSheet(sheet, []).sheet).toBe(sheet);
  });
});

describe("entries turned on and off", () => {
  const base = () => sheet([
    { label: "Nível", value: 9 },
    { label: "Armadura completa", value: 6, check: true, on: true },
    { label: "Armadura Arcana", value: 4, check: true },                          // a box without `on` starts off
    { label: "Defesa", value: "=10+floor(%Nível/2)+%{Armadura completa}+%{Armadura Arcana}" },
    { label: "Esquiva", parts: [{ label: "ARC", of: "Armadura Arcana" }, { label: "base", value: 2 }] },
  ]);
  it("an entry turned off counts as 0 in formulas, parts and the roll pop-up; the formula names it", () => {
    const s = base();
    expect(entryNamed(s, "Armadura Arcana")).toMatchObject({ check: true, on: false });
    expect(entryNamed(s, "Defesa")).toMatchObject({ value: 20, offs: ["Armadura Arcana"] });
    expect(entryNamed(s, "Esquiva")!.roll).toBe("+2");
    expect(numberOnSheet(s, "Armadura Arcana")).toBe(0);
  });
  it("the character turns it on and off, or makes any entry a box, apart from the file", () => {
    const s = base();
    const cast = withEdits(s, { "S/Armadura Arcana|on": true, "S/Armadura completa|on": false });
    expect(entryNamed(cast, "Defesa")).toMatchObject({ value: 18, offs: ["Armadura completa"] });
    const boxed = withEdits(s, { "S/Nível|check": true, "S/Nível|on": false, "S/Armadura Arcana|check": false });
    expect(entryNamed(boxed, "Defesa")!.value).toBe(20);                         // Nível 0, the Arcana counts again: 10+0+6+4
    expect(entryNamed(boxed, "Armadura Arcana")!.check).toBeUndefined();
  });
  it("effects on the token still reach it once it's back on", () => {
    const s = withEdits(base(), { "S/Armadura Arcana|on": true });
    expect(entryNamed(liveSheet(s, [{ ref: "Armadura Arcana", part: "value", name: "Fraco", n: -1 }]).sheet, "Defesa")!.value).toBe(23);
  });
});

describe("an entry's chat command (use)", () => {
  const base = () => sheet([
    { label: "Sabedoria", value: 3 },
    { label: "Armadura Arcana", value: 4, check: true },
    { label: "Curar Ferimentos", text: "Toca um aliado.", use: "/r heal 2d8+%Sabedoria Cura" },
    { label: "Escudo", use: "/r heal 1d4+%{Armadura Arcana}" },
    { label: "Raio", use: "/r atk 1d10" },
    { label: "Resistir", use: "/r save Fortitude" },
    { label: "Errado", use: "/r heal 1d6+%Nada" },
    { label: "Nada disso", use: "1d6" },
  ]);
  it("splits a command into its way, dice and label; names with spaces stay in the dice", () => {
    expect(useParts("/r heal 2d8+%Sabedoria Cura")).toEqual({ word: "heal", dice: "2d8+%Sabedoria", label: "Cura" });
    expect(useParts("/r attack 1d8+%{Força bruta} Machado")).toEqual({ word: "atk", dice: "1d8+%{Força bruta}", label: "Machado" });
    expect(useParts("/r save Fortitude")).toEqual({ word: "save", dice: "", label: "Fortitude" });
    expect(useParts("/r 1d20")).toBeNull();
  });
  it("works its dice out from the sheet, and what's turned off counts as 0; the pop-up reads what it came to", () => {
    const s = base();
    expect(entryNamed(s, "Curar Ferimentos")).toMatchObject({ use: "/r heal 2d8+3 Cura", formulas: { use: "/r heal 2d8+%Sabedoria Cura" } });
    expect(aimedRoll(entryNamed(s, "Curar Ferimentos")!.use!)).toEqual({ way: "heal", dice: "2d8+3", label: "Cura" });
    expect(entryNamed(s, "Escudo")).toMatchObject({ use: "/r heal 1d4", offs: ["Armadura Arcana"] });
    expect(entryNamed(s, "Raio")!.use).toBe("/r atk 1d10");
    expect(entryNamed(s, "Resistir")!.use).toBe("/r save Fortitude");
    expect(entryNamed(s, "Errado")).toMatchObject({ wrong: { field: "use", why: "name", ref: "Nada" } });
    expect(entryNamed(s, "Errado")!.use).toBeUndefined();
    expect(entryNamed(s, "Nada disso")!.use).toBeUndefined();
  });
  it("follows effects, and the character can write another", () => {
    expect(entryNamed(liveSheet(base(), [{ ref: "Sabedoria", part: "value", name: "Inspirado", n: 2 }]).sheet, "Curar Ferimentos")!.use).toBe("/r heal 2d8+5 Cura");
    const typed = withEdits(base(), { "S/Curar Ferimentos|use": "/r heal 3d8" });
    expect(entryNamed(typed, "Curar Ferimentos")!.use).toBe("/r heal 3d8");
    expect(entryNamed(typed, "Curar Ferimentos")!.formulas).toBeUndefined();
  });
});

describe("a part's number as a formula", () => {
  const base = () => sheet([
    { label: "Nível", value: 16 },
    { label: "Destreza", value: 1 },
    { label: "Forma Selvagem", value: 2, check: true, on: true },
    { label: "Acrobacia", parts: [{ label: "DES", of: "Destreza" }, { label: "½ nível", value: "=floor(%Nível/2)" }, { label: "outros", value: "+%{Forma Selvagem}" }] },
    { label: "Errada", parts: [{ label: "x", value: "=%Nada" }, { label: "base", value: 1 }] },
  ]);
  it("is worked out with the sheet, and follows it", () => {
    const s = base(), acro = entryNamed(s, "Acrobacia")!;
    expect(acro.roll).toBe("+11");
    expect(acro.parts![1]).toMatchObject({ formula: "=floor(%Nível/2)", value: 8 });
    expect(entryNamed(withEdits(s, { "S/Forma Selvagem|on": false, "S/Nível|value": "10" }), "Acrobacia")!.roll).toBe("+6");
    expect(entryNamed(liveSheet(s, [{ ref: "Nível", part: "value", name: "Bênção", n: 2 }]).sheet, "Acrobacia")!.roll).toBe("+12");
  });
  it("one that can't be worked out counts 0 and says why", () => {
    const e = entryNamed(base(), "Errada")!;
    expect(e.roll).toBe("+1");
    expect(e.parts![0]).toMatchObject({ value: 0, wrong: { why: "name", ref: "Nada" } });
    expect(e.wrong).toMatchObject({ field: "roll", why: "name" });
  });
  it("is typed at the table, and a number typed over it takes its place", () => {
    const typed = withEdits(base(), { "S/Errada|p0": "=%Nível*2" });
    expect(entryNamed(typed, "Errada")!.roll).toBe("+33");
    const plain = withEdits(base(), { "S/Acrobacia|p1": "5" });
    expect(entryNamed(plain, "Acrobacia")!.parts![1]).toEqual({ label: "½ nível", value: 5 });
  });
});

describe("notes", () => {
  it("are skipped; words with one stay words", async () => {
    const { formulaLike, notesOf } = await import("../src/shared/sheet/formula");
    expect(run("2 + [Arma Mágica] 1")).toBe("3");
    expect(run("1d6 [fogo] + %Destreza")).toBe("1d6+3");
    expect(notesOf("2 + [Arma Mágica] 1 [Arma Mágica]")).toEqual(["Arma Mágica"]);
    expect(formulaLike("[Arma Mágica]1")).toBe(true);
    expect(formulaLike("Espada [+1]")).toBe(false);
  });
});
