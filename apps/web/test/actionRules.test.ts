import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SYSTEM, cleanActionRules, cleanSystem, hasActionRules, onlyParts, partsOf, readSystemFile, systemFile, systemOf } from "@criticaltable/shared";

const t20 = readFileSync(new URL("../../../docs/examples/tormenta20-actions.json", import.meta.url), "utf8");

describe("action rules", () => {
  it("cleans what doesn't fit", () => {
    const a = cleanActionRules({
      lists: [{ name: "Alcance", options: [{ name: "Curto", value: 9 }, { name: "curto" }, "x", { name: "Toque", value: "no" }] }, { name: "alcance", options: [] }],
      kinds: [{ name: "Magia", fields: [
        { name: "Círculo", type: "number" }, { name: "círculo", type: "text" }, { name: "Alcance", type: "choice", list: "Alcance", role: "range" },
        { name: "Lugar", type: "choice", list: "Nenhuma" }, { name: "CD", type: "formula", role: "dc" }, { name: "Outra", type: "text", role: "dc" },
        { name: "X", type: "fly" },
      ], costs: [{ resource: "PM", formula: "%Círculo" }, { resource: "", formula: "1" }] }, { name: "magia" }, { fields: [] }],
    });
    expect(a.lists).toEqual([{ name: "Alcance", options: [{ name: "Curto", value: 9 }, { name: "x" }, { name: "Toque" }] }]);
    expect(a.kinds).toHaveLength(1);
    expect(a.kinds[0]!.fields.map(f => f.name)).toEqual(["Círculo", "Alcance", "CD", "Outra", "X"]);
    expect(a.kinds[0]!.fields[3]!.role).toBeUndefined();
    expect(a.kinds[0]!.costs).toEqual([{ resource: "PM", formula: "%Círculo" }]);
    expect(cleanSystem({}).actions).toEqual({ lists: [], kinds: [], library: [] });
  });

  it("reads the older shape", () => {
    const a = cleanActionRules({ activations: ["Padrão"], ranges: [{ name: "Curto", distance: 9 }],
      kinds: [{ name: "Magia", fields: ["circle", "range", "duration"], resource: "PM", costByCircle: [1, 3], limit: "%Nível", dc: "10+%Sab" }] });
    expect(a.lists.map(l => l.name)).toEqual(["Activation", "Range"]);
    expect(a.lists[1]!.options).toEqual([{ name: "Curto", value: 9 }]);
    const k = a.kinds[0]!;
    expect(k.fields.find(f => f.role === "range")).toMatchObject({ type: "choice", list: "Range" });
    expect(k.fields.find(f => f.role === "dc")).toMatchObject({ type: "formula", default: "10+%Sab" });
    expect(k.costs).toEqual([{ resource: "PM", formula: "pick(%Circle, 1, 3)", most: "%Nível" }]);
  });

  it("the Tormenta20 example loads as a part of its own and replaces the table's block", () => {
    const file = readSystemFile(t20)!;
    expect(partsOf(file)).toEqual(["actions"]);
    expect(file.actions!.kinds.map(k => k.name)).toEqual(["Magia", "Poder", "Perícia", "Ataque"]);
    expect(file.actions!.kinds[0]!.costs[0]!.formula).toBe("pick(%Círculo, 1, 3, 6, 10, 15)");
    const table = { ...DEFAULT_SYSTEM, actions: cleanActionRules({ kinds: [{ name: "Old" }] }) };
    const after = systemOf(file, table);
    expect(after.actions.kinds[0]!.name).toBe("Magia");
    expect(systemOf(onlyParts(file, []), table).actions.kinds[0]!.name).toBe("Old");
  });

  it("a saved file carries the block only when there is one", () => {
    expect(systemFile("x", DEFAULT_SYSTEM, []).actions).toBeUndefined();
    const sys = cleanSystem({ actions: { lists: [{ name: "Ação", options: [] }] } });
    expect(systemFile("x", sys, []).actions).toEqual({ lists: [{ name: "Ação", options: [] }], kinds: [], library: [] });
  });
  it("keeps the list of actions: each name once, a bounded action, a rule text", () => {
    const big = { steps: [{ do: "say", label: "x".repeat(5000) }] };
    const got = cleanActionRules({ library: [
      { label: " Bola de Fogo ", text: "Uma explosão.", action: { kind: "Magia", steps: [{ do: "atk", dice: "6d6" }] } },
      { label: "bola de fogo", action: { steps: [] } }, { label: "Sem ação" }, { label: "Lista", action: [] }, { label: "Grande", action: big },
    ] }).library;
    expect(got).toEqual([{ label: "Bola de Fogo", text: "Uma explosão.", action: { kind: "Magia", steps: [{ do: "atk", dice: "6d6" }] } }]);
    expect(hasActionRules(cleanActionRules({ library: got }))).toBe(true);
  });
});
