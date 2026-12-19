import { describe, expect, it } from "vitest";
import { cleanActionRules } from "@criticaltable/shared";
import { cleanSheet, liveSheet, reworkAction } from "../src/shared/sheet/json";
import { withOptions } from "../src/shared/sheet/action";

// a list whose options carry a save, an outcome and numbers; a kind that reads them, pays with the resource a field names
const rules = cleanActionRules({
  lists: [
    { name: "Resistência", columns: [{ name: "Teste", kind: "save" }, { name: "Sucesso", kind: "outcome" }, { name: "Bah:x", kind: "number" }],
      options: [{ name: "Vontade anula", cells: { teste: "Vontade", Sucesso: "none" } }, { name: "Reflexos metade", cells: { Teste: "Reflexos", Sucesso: "HALF" } }, { name: "Nenhuma" }] },
    { name: "Tamanho", columns: [{ name: "Dano", kind: "text" }, { name: "Bônus", kind: "number" }],
      options: [{ name: "Pequeno", cells: { Dano: "1d6", Bônus: "1" } }, { name: "Médio", cells: { Dano: "2d6", Bônus: 2 } }, { name: "Grande", cells: { Dano: "3d6", Bônus: 4, Nada: 9 } }] },
    { name: "Espaço", options: [{ name: "Espaço 1" }, { name: "Espaço 2" }, { name: "Espaço 3" }] },
  ],
  kinds: [{ name: "Magia", fields: [
    { name: "Resistência", type: "choice", list: "Resistência", role: "save" },
    { name: "Tamanho", type: "choice", list: "Tamanho", default: "Pequeno" },
    { name: "Slot", type: "choice", list: "Espaço", default: "Espaço 1" },
    { name: "CD", type: "formula", default: "10+%{Tamanho:Bônus}", role: "dc" },
  ], costs: [{ resource: "%{Slot}", formula: "1" }, { resource: "PM", formula: "%{Tamanho:Bônus}" }],
  steps: [{ do: "atk", dice: "%{Tamanho:Dano}+%{Tamanho:Bônus}" }] }],
});

describe("list columns", () => {
  it("keeps the columns' cells as each kind takes them", () => {
    const [res, size] = rules.lists;
    expect(res!.columns).toEqual([{ name: "Teste", kind: "save" }, { name: "Sucesso", kind: "outcome" }]);
    expect(res!.options[1]).toEqual({ name: "Reflexos metade", cells: { Teste: "Reflexos", Sucesso: "half" } });
    expect(size!.options[0]!.cells).toEqual({ Dano: "1d6", Bônus: 1 });
    expect(size!.options[2]!.cells).toEqual({ Dano: "3d6", Bônus: 4 });
  });

  it("reads the resistance, formulas and the resource from the options picked", () => {
    const s = cleanSheet({ name: "T", sections: [{ title: "Magias", kind: "Magia", entries: [
      { label: "Raio", cells: { Resistência: "Reflexos metade", Tamanho: "Médio" }, action: { kind: "Magia", steps: [] } },
      { label: "Luz", cells: { Resistência: "Nenhuma" }, action: { kind: "Magia", steps: [], resist: { save: "Fortitude" } } },
    ] }] }, rules);
    const [raio, luz] = s.sections[0]!.entries;
    expect(raio!.action?.resist).toMatchObject({ save: "Reflexos", onSuccess: "half", n: 12 });
    expect(raio!.action?.steps[0]?.dice).toBe("2d6+2");
    expect(raio!.action?.cost).toMatchObject([{ resource: "%{Slot}", of: "Espaço 1", value: 1 }, { resource: "PM", value: 2 }]);
    expect(raio!.cost).toEqual([{ resource: "Espaço 1", value: 1 }, { resource: "PM", value: 2 }]);
    expect(luz!.action?.resist).toBeUndefined();
  });

  it("works options that change fields out again: a choice's next option, its resistance, costs and dice", () => {
    const s = cleanSheet({ name: "T", sections: [{ title: "Magias", kind: "Magia", entries: [
      { label: "Raio", cells: { Resistência: "Vontade anula" }, action: { kind: "Magia", steps: [], options: [
        { name: "Maior", fields: { Tamanho: "+1" }, max: 2 }, { name: "Ágil", fields: { Resistência: "Reflexos metade" }, dc: "1" }, { name: "Nível", fields: { Slot: "+1" }, max: 3 },
      ] } },
    ] }] }, rules);
    const live = liveSheet(s, []), e = live.sheet.sections[0]!.entries[0]!;
    const rework = (a: Parameters<typeof reworkAction>[3]) => reworkAction(live.sheet, live.fx, e, a);
    const cast = withOptions(e.action!, [2, 1, 1], { rules, rework });
    expect(cast.reworked).toBe(true);
    expect(cast.action.fields).toMatchObject({ Tamanho: "Grande", Resistência: "Reflexos metade", Slot: "Espaço 2" });
    expect(cast.action.resist).toMatchObject({ save: "Reflexos", onSuccess: "half", n: 15 });
    expect(cast.action.steps[0]?.dice).toBe("3d6+4");
    expect(cast.action.cost).toMatchObject([{ of: "Espaço 2", value: 1 }, { resource: "PM", value: 4 }]);
    // past the list's end it stays on the last option
    expect(withOptions(e.action!, [0, 0, 3], { rules }).action.fields?.Slot).toBe("Espaço 3");
  });
});

describe("damage names from a list", () => {
  it("takes the list's options, follows its edits, and keeps the names when the list goes", async () => {
    const { cleanSystem } = await import("@criticaltable/shared");
    const lists = [{ name: "Elementos", options: [{ name: "Fogo" }, { name: "Frio" }] }];
    const s = cleanSystem({ actions: { lists }, targets: { types: ["Corte"], elements: ["velho"], elementsList: "elementos", tagsList: "Nada" } });
    expect(s.targets).toMatchObject({ types: ["Corte"], elements: ["Fogo", "Frio"], elementsList: "Elementos" });
    expect(s.targets.tagsList).toBeUndefined();
    const more = cleanSystem({ ...s, actions: { ...s.actions, lists: [{ name: "Elementos", options: [{ name: "Fogo" }, { name: "Ácido" }] }] } });
    expect(more.targets.elements).toEqual(["Fogo", "Ácido"]);
    const gone = cleanSystem({ ...more, actions: { ...more.actions, lists: [] } });
    expect(gone.targets).toMatchObject({ elements: ["Fogo", "Ácido"] });
    expect(gone.targets.elementsList).toBeUndefined();
  });
});

describe("outcome lists and list columns", () => {
  it("keeps a column's list, picks outcomes from a list, and works out what a save leaves", async () => {
    const { saveOutcomeOf, outcomeShare } = await import("@criticaltable/shared");
    const r = cleanActionRules({ lists: [
      { name: "Resultados", columns: [{ name: "Dano", kind: "damage" }, { name: "Efeitos", kind: "effects" }],
        options: [{ name: "Um terço", cells: { Dano: "%Dano/3", Efeitos: "half" } }, { name: "Ruim", cells: { Efeitos: "talvez" } }] },
      { name: "Resistência", columns: [{ name: "Teste", kind: "save" }, { name: "Sucesso", kind: "outcome" }, { name: "Elemento", kind: "list", list: "@damage" }],
        options: [{ name: "Ref", cells: { Teste: "Reflexos", Sucesso: "Um terço", Elemento: "Fogo" } }] },
    ] });
    expect(r.lists[1]!.columns![2]).toEqual({ name: "Elemento", kind: "list", list: "@damage" });
    expect(r.lists[1]!.options[0]!.cells).toEqual({ Teste: "Reflexos", Sucesso: "Um terço", Elemento: "Fogo" });
    expect(r.lists[0]!.options[1]!.cells).toBeUndefined();                       // not one of the effects
    expect(saveOutcomeOf(r, "um terço")).toEqual({ name: "Um terço", left: "%Dano/3", effects: "half" });
    expect(outcomeShare("%Dano/3", 30, () => null)).toBe(1 / 3);
    expect(outcomeShare("%Dano-%RD", 30, n => (n === "RD" ? 5 : null))).toBeCloseTo(25 / 30);
  });
});
