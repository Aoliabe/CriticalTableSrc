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
  it("keeps how the sheet and its sections are set up: looks, columns, names, kinds and who may add", () => {
    const setup = {
      poderes: { title: "Poderes", columns: 1, kind: "Poder", addable: true, look: { width: 3 }, fields: [{ name: "Custo PM", type: "number" }, { name: "Tipo", type: "choice", options: [], list: "Poder" }] },
      gear: { title: "Equipamento", addable: true, labels: { value: "Item" }, look: { width: 6, rows: 4 }, fields: [{ name: "Peso", type: "number", total: true }] },
      armor: { title: "Armadura", labels: { value: "Defesa" }, fields: [{ name: "Penalidade", type: "number", total: true }, { name: "Bônus", type: "number" }] },
      skills: { title: "Perícias", addable: true },
    };
    const full = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "Adella", look: { page: "#d62e2e", width: 7 }, notes: "dela", sections: [
      { ...setup.poderes, entries: [{ label: "Sortudo", cells: { "Custo PM": 2 } }] },
      { ...setup.gear, entries: [{ label: "Corda", cells: { Peso: 1 } }] },
      { ...setup.armor, entries: [{ label: "Escudo", value: 2, check: true, on: true, say: true, passive: { changes: [{ to: "Defesa", add: "+2" }] }, cells: { Penalidade: 1, "Bônus": "=1+1" } }] },
      { ...setup.skills, entries: [{ label: "Luta", parts: [{ label: "treino", value: 4 }] }] },
    ] }));
    expect([...keptByDefault(full)]).toEqual([2, 3]);
    const m = emptySheet(full, "Modelo", keptByDefault(full));
    expect(m.look).toEqual({ page: "#d62e2e", width: 7 });
    expect(m).not.toHaveProperty("notes");
    expect(m.sections).toEqual([
      { ...setup.poderes, entries: [] },
      { ...setup.gear, entries: [] },
      { ...setup.armor, entries: [{ label: "Escudo", value: 0, check: true, on: true, say: true, cells: { "Bônus": "=1+1" } }] },
      { ...setup.skills, entries: [{ label: "Luta", parts: [{ label: "treino", value: 0 }] }] },
    ]);
    // read again it's the same sheet, its cell's formula still one
    const again = parseSheetJson(JSON.stringify(m));
    expect(again.look).toEqual(m.look);
    expect(again.sections[2]!.entries[0]!.cellFormulas).toEqual({ "Bônus": "=1+1" });
    expect(again.sections[0]).toMatchObject(setup.poderes);
  });
});
