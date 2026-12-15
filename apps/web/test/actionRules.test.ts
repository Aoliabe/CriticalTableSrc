import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SYSTEM, circleCost, cleanActionRules, cleanSystem, onlyParts, partsOf, readSystemFile, systemFile, systemOf } from "@criticaltable/shared";

const t20 = readFileSync(new URL("../../../docs/examples/tormenta20-actions.json", import.meta.url), "utf8");

describe("action rules", () => {
  it("cleans what doesn't fit", () => {
    const a = cleanActionRules({ activations: ["Padrão", "padrão", 3, ""], ranges: ["Toque", { name: "Curto", distance: 9 }, { name: "x", distance: -1 }],
      kinds: [{ name: "Magia", fields: ["circle", "fly", "circle"], costByCircle: [1, 3], dc: "10+%Nível" }, { name: "magia" }, { fields: [] }] });
    expect(a).toEqual({ activations: ["Padrão"], ranges: [{ name: "Toque" }, { name: "Curto", distance: 9 }, { name: "x" }],
      kinds: [{ name: "Magia", fields: ["circle"], costByCircle: [1, 3], dc: "10+%Nível" }] });
    expect(cleanActionRules({ kinds: [{ name: "K", costByCircle: [1, -2] }] }).kinds[0]).toEqual({ name: "K" });
    expect(cleanSystem({}).actions).toEqual({ activations: [], ranges: [], kinds: [] });
  });

  it("the Tormenta20 example loads as a part of its own and replaces the table's block", () => {
    const file = readSystemFile(t20)!;
    expect(partsOf(file)).toEqual(["actions"]);
    expect(file.actions!.kinds.map(k => k.name)).toEqual(["Magia", "Poder", "Perícia"]);
    const table = { ...DEFAULT_SYSTEM, actions: cleanActionRules({ kinds: [{ name: "Old" }] }) };
    const after = systemOf(file, table);
    expect(after.actions.kinds[0]!.name).toBe("Magia");
    expect(circleCost(after.actions, "magia", 3)).toBe(6);
    expect(systemOf(onlyParts(file, []), table).actions.kinds[0]!.name).toBe("Old");
  });

  it("a saved file carries the block only when there is one", () => {
    expect(systemFile("x", DEFAULT_SYSTEM, []).actions).toBeUndefined();
    const sys = cleanSystem({ actions: { activations: ["Ação"] } });
    expect(systemFile("x", sys, []).actions).toEqual({ activations: ["Ação"], ranges: [], kinds: [] });
  });
});
