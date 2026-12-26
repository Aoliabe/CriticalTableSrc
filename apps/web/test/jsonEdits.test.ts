import { describe, expect, it } from "vitest";
import { canGrow, cleanSheet, jsonRollables } from "../src/shared/sheet/json";
import { cellKey, entryIds, fromLibraryChange, libraryNamed, libraryOfKind, moveChange, notesChange, withEdits } from "../src/shared/sheet/jsonEdits";

const sheet = cleanSheet({
  name: "Adella",
  notes: "old notes",
  sections: [
    { title: "Atributos", entries: [{ label: "Destreza", value: "+1", roll: "+1" }, { label: "Carisma", value: "+8", roll: "+8" }] },
    { title: "Perícias", entries: [{ label: "Diplomacia", roll: "+99", parts: [
      { label: "CAR", of: "Carisma" }, { label: "½ nível", value: 8 }, { label: "treino", value: 6, check: true, on: true }, { label: "outros", value: 9 }] }] },
    { title: "Ataques", entries: [{ label: "Adaga", kind: "attack", roll: "+5", damage: "1d4" }, { label: "Adaga", kind: "attack", roll: "+7", damage: "1d4+2" }] },
  ],
});

describe("JSON sheets: parts and a character's changes", () => {
  it("adds a total up from its parts", () => {
    expect(sheet.sections[1].entries[0].roll).toBe("+31");
  });
  it("keys entries by section and label, counting repeats", () => {
    expect(entryIds(sheet)[2]).toEqual(["Ataques/Adaga", "Ataques/Adaga#2"]);
  });
  it("lays changes over the sheet", () => {
    const s = withEdits(sheet, {
      "Atributos/Carisma|value": "+2",                 // the skill follows its attribute
      "Perícias/Diplomacia|p2on": false,               // untrained
      "Perícias/Diplomacia|p3": "1",
      "Ataques/Adaga#2|gone": true,
      "Ataques/Adaga|damage": "1d6",
      "Ataques/+k1|new": "attack", "Ataques/+k1|label": "Arco", "Ataques/+k1|roll": "+4", "Ataques/+k1|damage": "1d8",
      "Ataques/+k2|new": "", "Ataques/+k2|label": "  ",  // no name: left out
      ...notesChange("new notes"),
    });
    expect(s.sections[1].entries[0].roll).toBe("+11");
    expect(s.sections[2].entries.map(e => [e.id, e.label, e.damage])).toEqual([["Ataques/Adaga", "Adaga", "1d6"], ["Ataques/+k1", "Arco", "1d8"]]);
    expect(jsonRollables(s).find(r => r.label === "Arco" && r.kind === "attack")?.roll).toBe("1d20+4");
    expect(s.notes).toBe("new notes");
  });
  it("erased notes stay erased", () => {
    expect(withEdits({ ...sheet, notes: "from the file" }, notesChange("")).notes ?? "").toBe("");
  });
  it("leaves a roll that isn't dice out", () => {
    const s = withEdits(sheet, { "Ataques/Adaga|roll": "lots" });
    expect(s.sections[2].entries[0].roll).toBeUndefined();
  });
  it("moves an entry within its section, added ones too", () => {
    const ids = ["Ataques/Adaga", "Ataques/Adaga#2", "Ataques/+k1"];
    const moved = moveChange(ids, "Ataques/+k1", "Ataques/Adaga");
    expect(moved).toEqual({ "Ataques/+k1|at": "0", "Ataques/Adaga|at": "1", "Ataques/Adaga#2|at": "2" });
    const s = withEdits(sheet, { "Ataques/+k1|new": "attack", "Ataques/+k1|label": "Arco", ...moved, ...moveChange(["Ataques/+k1", "Ataques/Adaga", "Ataques/Adaga#2"], "Ataques/Adaga", "Ataques/Adaga#2", true) });
    expect(s.sections[2].entries.map(e => e.id)).toEqual(["Ataques/+k1", "Ataques/Adaga#2", "Ataques/Adaga"]);
  });
});

it("a bookmark (|pin) survives the sheet's checks", () => {
  const s: any = { name: "A", sections: [{ title: "Habilidades", entries: [{ label: "Investida mortal", text: "x" }] }] };
  expect(withEdits(s, { "Habilidades/Investida mortal|pin": true }).sections[0]!.entries[0]!.pin).toBe(true);
  expect(withEdits(s, {}).sections[0]!.entries[0]!.pin).toBeUndefined();
});

it("table cells changed at the table: text, numbers, formulas, boxes, a choice offered", () => {
  const s = cleanSheet({ name: "A", sections: [{ title: "Itens", addable: true, fields: [{ name: "Peso", type: "number", total: true }, { name: "Usado", type: "check" },
    { name: "Tipo", type: "choice", options: ["Arma", "Armadura"] }], entries: [{ label: "Espada", cells: { Peso: 2, Tipo: "Arma" } }, { label: "Escudo", cells: { Peso: 3 } }] },
    { title: "Atributos", entries: [{ label: "Força", value: 2 }] }] });
  const id = "Itens/Espada";
  const got = withEdits(s, { [cellKey(id, "Peso")]: "5", [cellKey(id, "Usado")]: true, [cellKey(id, "Tipo")]: "Escudo", [cellKey("Itens/Escudo", "Peso")]: "=%Força*2" });
  expect(got.sections[0]!.entries[0]!.cells).toEqual({ Peso: 5, Usado: true });          // a choice not offered is left out
  expect(got.sections[0]!.entries[1]!.cellFormulas).toEqual({ Peso: "=%Força*2" });
  expect(got.sections[0]!.totals).toEqual({ Peso: 9 });
  expect(withEdits(s, { [cellKey(id, "Peso")]: "" }).sections[0]!.entries[0]!.cells).toEqual({ Tipo: "Arma" });
  // only the marked section takes new entries; a sheet with none marked lets every one
  expect(s.sections.map(x => canGrow(s, x))).toEqual([true, false]);
  const none = cleanSheet({ name: "B", sections: [{ title: "x", addable: "yes", entries: [] }, { title: "y", entries: [] }] });
  expect(none.sections.map(x => canGrow(none, x))).toEqual([true, true]);
});

it("an entry added from the system's saved actions: its fields, options and when hit; a cell typed wins; a fix there reaches it", () => {
  const rules = {
    lists: [], kinds: [{ name: "Poder", fields: [{ name: "Custo PM", type: "number" as const }, { name: "Redução", type: "number" as const }],
      costs: [{ resource: "PM", formula: "%{Custo PM}" }] }],
    library: [{ label: "Força dos Rochedos", text: "Reduz dano.", action: { kind: "Poder", steps: [], fields: { "Custo PM": "1", Redução: "10" },
      options: [{ name: "Aprimoramento", cost: "1", max: "%Sabedoria-1", fields: { Redução: "+10" } }], whenHit: { does: "cut", by: "%{Redução}" } } }],
  };
  const sheet = cleanSheet({ format: "criticaltable-sheet", name: "N", sections: [{ title: "Poderes", kind: "Poder", addable: true, fields: [], entries: [] }] });
  const change = fromLibraryChange("Poderes", "força dos rochedos");
  const id = Object.keys(change)[0].split("|")[0];
  const e = withEdits(sheet, change as any, rules as any).sections[0].entries[0];
  expect(e.text).toBe("Reduz dano.");
  expect(e.action?.options?.[0]?.name).toBe("Aprimoramento");
  expect(e.action?.whenHit?.does).toBe("cut");
  expect(e.action?.fields?.["Redução"]).toBe("10");
  const typed = withEdits(sheet, { ...change, [cellKey(id, "Redução")]: "20" } as any, rules as any).sections[0].entries[0];
  expect(String(typed.action?.fields?.["Redução"])).toBe("20");
  const fixed = { ...rules, library: [{ ...rules.library[0], action: { ...rules.library[0].action, fields: { "Custo PM": "2", Redução: "10" } } }] };
  expect(withEdits(sheet, change as any, fixed as any).sections[0].entries[0].action?.fields?.["Custo PM"]).toBe("2");
  expect(libraryOfKind(rules.library, "poder").length).toBe(1);
  expect(libraryOfKind(rules.library, "Magia").length).toBe(0);
});

it("an entry of the file that names a saved action: its fields and text take the place of the file's; the rest stays", () => {
  const rules = {
    lists: [], kinds: [{ name: "Poder", fields: [{ name: "Custo PM", type: "number" as const }, { name: "Redução", type: "number" as const }], costs: [] }],
    library: [{ label: "Força dos Rochedos", text: "Reduz dano.", action: { kind: "Poder", steps: [], fields: { "Custo PM": "1", Redução: "10" } } }],
  };
  const sheet = cleanSheet({ format: "criticaltable-sheet", name: "N", sections: [{ title: "Poderes", kind: "Poder", fields: [
    { name: "Custo PM", type: "number" }, { name: "Redução", type: "number" }, { name: "Nota", type: "text" }], entries: [
    { label: "Forca dos Rochedos", from: "Forca dos Rochedos", text: "Como no Roll20.", cells: { "Custo PM": 3, Nota: "minha" } },
    { label: "Outro", from: "Nenhum assim", cells: { "Custo PM": 3 } },
  ] }] });
  expect(sheet.sections[0].entries[0].from).toBe("Forca dos Rochedos");
  const [rock, other] = withEdits(sheet, {}, rules as any).sections[0].entries;
  expect(rock.text).toBe("Reduz dano.");
  expect(rock.action?.fields).toMatchObject({ "Custo PM": "1", Redução: "10", Nota: "minha" });
  expect(rock.cells).toMatchObject({ "Custo PM": 1, Nota: "minha" });
  const typed = withEdits(sheet, { [cellKey("Poderes/Forca dos Rochedos", "Custo PM")]: "2" }, rules as any).sections[0].entries[0];
  expect(String(typed.action?.fields?.["Custo PM"])).toBe("2");
  expect(other.action?.fields?.["Custo PM"]).toBe(3);                 // no such action at this table: the file's
  expect(withEdits(sheet, {}).sections[0].entries[0].action?.fields?.["Custo PM"]).toBe(3);
});

it("finds a saved action by its name, without accents, or without its note", () => {
  const act = (label: string, kind = "Poder") => ({ label, action: { kind, steps: [] } }) as any;
  const library = [act("Eclético"), act("Conhecimento Mágico (Arcanista)"), act("Conhecimento Mágico (Clérigo)"), act("Bola de Fogo", "Magia"),
    act("Autoridade Eclesiástica (Básico, Clérigo)"), act("Julgamento Divino: Zelo"), act("Tentáculos de Trevas", "Magia")];
  expect(libraryNamed(library, "ecletico")?.label).toBe("Eclético");
  expect(libraryNamed(library, "Eclético (Bardo)")?.label).toBe("Eclético");
  expect(libraryNamed(library, "Conhecimento mágico (Clerigo)")?.label).toBe("Conhecimento Mágico (Clérigo)");
  expect(libraryNamed(library, "Conhecimento mágico")).toBeUndefined();          // which of them: not said
  expect(libraryNamed(library, "Autoridade Eclesiástica (Clérigo)")?.label).toBe("Autoridade Eclesiástica (Básico, Clérigo)");
  expect(libraryNamed(library, "Bola de fogo (Arcanista)", "Magia")?.label).toBe("Bola de Fogo");
  expect(libraryNamed(library, "Bola de fogo (Arcanista)", "Poder")).toBeUndefined();
  expect(libraryNamed(library, "Bola de Fogo", "Poder")).toBeUndefined();                    // a spell's name in a powers' section
  expect(libraryNamed(library, "Zelo")?.label).toBe("Julgamento Divino: Zelo");                 // past the label's prefix
  expect(libraryNamed(library, "Tentáculo de Trevas")?.label).toBe("Tentáculos de Trevas");     // loosely
});
