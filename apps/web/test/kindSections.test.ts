import { describe, expect, it } from "vitest";
import { cleanActionRules } from "@criticaltable/shared";
import { cleanSheet } from "../src/shared/sheet/json";
import { resistOf } from "../src/shared/sheet/action";
import { cellKey, entryIds, withEdits } from "../src/shared/sheet/jsonEdits";

const rules = cleanActionRules({
  lists: [{ name: "Execução", options: [{ name: "Padrão" }, { name: "Movimento" }] }, { name: "Duração", options: [{ name: "Cena" }, { name: "Sustentada" }] }],
  kinds: [{ name: "Magia", fields: [
    { name: "Círculo", type: "number", default: "1" },
    { name: "Execução", type: "choice", list: "Execução", default: "Padrão" },
    { name: "CD", type: "formula", default: "10+%Carisma", role: "dc" },
  ], costs: [{ resource: "PM", formula: "pick(%Círculo, 1, 3, 6)" }] }],
});
const raw = {
  name: "Adella",
  sections: [
    { title: "Atributos", entries: [{ label: "Carisma", value: 5 }] },
    { title: "Magias", kind: "Magia", fields: [
      { name: "Duração", type: "choice", list: "Duração", options: ["cena"] }, { name: "Preparada", type: "check" }],
      entries: [
        { label: "Sono", cells: { Duração: "cena", Preparada: true }, action: { fields: { Círculo: 2 }, resist: { save: "Vontade" }, steps: [] } },
        { label: "Raio", cells: { Duração: "Sustentada", CD: "=12+%Carisma" } },
      ] },
  ],
};

describe("sections of an action kind", () => {
  it("reads its cells as the action's fields, without the system", () => {
    const s = cleanSheet(raw), [sono, raio] = s.sections[1]!.entries;
    expect(s.sections[1]!.kind).toBe("Magia");
    expect(sono!.action).toMatchObject({ kind: "Magia", fields: { Círculo: 2, Duração: "cena" } });
    expect(sono!.cells).toEqual({ Duração: "cena", Preparada: true });
    // a value not among the written options is kept: the system's list may have it
    expect(raio!.action?.fields).toEqual({ Duração: "Sustentada" });
  });

  it("takes the kind's columns, the list's options, defaults and costs at a table with the system", () => {
    const s = cleanSheet(raw, rules), sec = s.sections[1]!, [sono, raio] = sec.entries;
    expect(sec.fields!.map(f => f.name)).toEqual(["Duração", "Preparada", "Círculo", "Execução", "CD"]);
    expect(sec.fields![0]!.options).toEqual(["Cena", "Sustentada"]);
    expect(sono!.cells).toMatchObject({ Duração: "Cena", Círculo: 2, Execução: "Padrão", CD: 15 });
    expect(sono!.action?.resist).toMatchObject({ dc: "%{CD}", n: 15 });
    expect(sono!.action?.cost?.[0]).toMatchObject({ resource: "PM", value: 3 });
    expect(raio!.cells).toMatchObject({ CD: 17, Círculo: 1 });
    expect(raio!.cellFormulas).toEqual({ CD: "=12+%Carisma" });
  });

  it("writes a cell edit into the action, and a new entry is an action of the kind", () => {
    const file = cleanSheet(raw), [, ids] = entryIds(file);
    const s = withEdits(file, { [cellKey(ids![0]!, "Círculo")]: "3", [cellKey(ids![0]!, "Duração")]: "", "Magias/+a|new": "", "Magias/+a|label": "Luz" }, rules);
    const [sono, , luz] = s.sections[1]!.entries;
    expect(sono!.action?.fields?.Círculo).toBe(3);
    expect(sono!.action?.fields?.Duração).toBeUndefined();
    expect(sono!.action?.cost?.[0]?.value).toBe(6);
    expect(luz).toMatchObject({ label: "Luz", action: { kind: "Magia", fields: { Círculo: 1, Execução: "Padrão" } } });
  });
});

describe("save role", () => {
  it("reads the resistance from words", () => {
    expect(resistOf("")).toBeUndefined();
    expect(resistOf("nenhuma")).toBeNull();
    expect(resistOf("Vontade anula")).toEqual({ save: "Vontade", onSuccess: "none" });
    expect(resistOf("fortitude reduz à metade")).toEqual({ save: "Fortitude", onSuccess: "half" });
    expect(resistOf("Reflexos")).toEqual({ save: "Reflexos" });
  });
  it("sets the action's resist from the cell", () => {
    const withSave = cleanActionRules({ ...rules, kinds: [{ ...rules.kinds[0], fields: [...rules.kinds[0].fields, { name: "Resistência", type: "text", role: "save" }] }] });
    const sheet = cleanSheet({ name: "T", sections: [{ title: "Magias", kind: "Magia", entries: [
      { label: "Sono", cells: { Resistência: "Vontade parcial" }, action: { kind: "Magia", steps: [] } },
      { label: "Raio", cells: { Resistência: "-" }, action: { kind: "Magia", steps: [], resist: { save: "Reflexos" } } },
    ] }] }, withSave);
    const done = withEdits(sheet!, {}, withSave);
    const [sono, raio] = done.sections[0].entries;
    expect(sono.action?.resist).toMatchObject({ save: "Vontade", onSuccess: "partial", dc: expect.any(String) });
    expect(raio.action?.resist).toBeUndefined();
  });
  it("shows a dice field as written (its step rolls it), and a field it can't work out as wrong", () => {
    const atk = cleanActionRules({ kinds: [{ name: "Ataque", fields: [{ name: "Dano", type: "formula" }, { name: "CD", type: "formula" }], steps: [{ do: "atk", dice: "%Dano" }] }] });
    const s = cleanSheet({ name: "Ana", sections: [{ title: "A", entries: [{ label: "Força", value: 3 }] }, { title: "Armas", kind: "Ataque",
      entries: [{ label: "Espada", cells: { Dano: "1d8+%Força", CD: "=10+%Nada" } }] }] }, atk);
    const e = s.sections[1]!.entries[0]!;
    expect(e.cells?.Dano).toBe("1d8+%Força");
    expect(e.cellWrong?.Dano).toBeUndefined();
    expect(e.cellWrong?.CD).toMatchObject({ why: "name" });
  });
});
