import { describe, expect, it } from "vitest";
import { emptySheet, keptByDefault } from "../src/shared/sheet/emptySheet";
import { parseSheetJson } from "../src/shared/sheet/json";

const sheet = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "Adella", system: "Tormenta20", sections: [
  { title: "Personagem", entries: [{ label: "Raça", value: "Elfa" }, { label: "PV", value: 27, max: 30 }, { label: "Nível", value: "5" }] },
  { title: "Atributos", entries: [{ label: "Força", roll: "+2" }] },
  { title: "Perícias", entries: [{ label: "Luta", roll: "+7", parts: [{ label: "FOR", of: "Força" }, { label: "treino", value: 4, check: true, on: true }] }] },
  { title: "Ataques", entries: [{ label: "Espada", kind: "attack", roll: "+7", damage: "1d8+2" }] },
  { title: "Poderes", entries: [{ label: "Sortudo", text: "rolar de novo" }] },
] }));

describe("a model sheet made from a filled one", () => {
  it("keeps the fixed sections and leaves the character's own lists out", () => {
    expect([...keptByDefault(sheet)]).toEqual([0, 1, 2]);
  });
  it("keeps every field with nothing written in it", () => {
    const m = emptySheet(sheet, "  Ficha T20 ", keptByDefault(sheet));
    expect(m).toMatchObject({ format: "criticaltable-sheet", name: "Ficha T20", system: "Tormenta20" });
    expect(m.sections.map(s => s.entries.length)).toEqual([3, 1, 1, 0, 0]);
    expect(m.sections[0]!.entries).toEqual([{ label: "Raça" }, { label: "PV", value: 0, max: 0 }, { label: "Nível", value: "0" }]);
    expect(m.sections[1]!.entries).toEqual([{ label: "Força", roll: "+0" }]);
    expect(m.sections[2]!.entries[0]!.parts).toEqual([{ label: "FOR", of: "Força" }, { label: "treino", value: 0, check: true, on: false }]);
    // what comes out is a sheet again
    expect(parseSheetJson(JSON.stringify(m)).sections).toHaveLength(5);
  });
  it("empties an attack, when the master keeps that section", () => {
    const m = emptySheet(sheet, "", new Set([3]));
    expect(m.name).toBe("Adella");
    expect(m.sections[3]!.entries).toEqual([{ label: "Espada", kind: "attack", roll: "+0" }]);
  });
});
