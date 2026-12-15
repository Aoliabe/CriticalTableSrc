import { describe, expect, it } from "vitest";
import { cleanActionRules } from "@criticaltable/shared";
import { actionCost, actionOf, cleanAction, entryOfAction, rolledSteps, stepAim } from "../src/shared/sheet/action";
import { actionLines } from "../src/sessionSrc/panels/master/ActionsSection";
import { cleanSheet } from "../src/shared/sheet/json";

describe("actions", () => {
  it("reads a use as an action of one step", () => {
    expect(actionOf({ use: "/r heal 2d8+3 Cura" })).toEqual({ steps: [{ do: "heal", dice: "2d8+3", label: "Cura" }] });
    expect(actionOf({ use: "/r save Vontade" })).toEqual({ steps: [{ do: "save", label: "Vontade" }] });
    expect(stepAim(actionOf({ use: "/r atk 1d8+2" })!.steps[0]!)).toEqual({ way: "hurt", dice: "1d8+2", label: "" });
  });

  it("an action wins over a use", () => {
    expect(actionOf({ use: "/r heal 1d4", action: { steps: [{ do: "save", label: "Reflexos" }] } })!.steps[0]!.do).toBe("save");
  });

  it("cleans what doesn't fit", () => {
    const a = cleanAction({ kind: "spell", circle: 2, range: "medium", resist: { save: "Reflexos", onSuccess: "half", x: 1 },
      steps: [{ do: "save" }, { do: "atk", dice: "6d6", label: "fogo" }, { do: "fly" }, { do: "say" }, { do: "heal", dice: "bad!" }] });
    expect(a).toEqual({ kind: "spell", circle: 2, range: "medium", resist: { save: "Reflexos", onSuccess: "half" },
      steps: [{ do: "save" }, { do: "atk", dice: "6d6", label: "fogo" }, { do: "heal" }] });
    expect(rolledSteps(a!).length).toBe(3);
    expect(cleanAction({ steps: [] })).toBeUndefined();
  });

  it("a sheet keeps an entry's action and works out its formulas", () => {
    const sheet = cleanSheet({ name: "Mago", sections: [{ title: "", entries: [
      { label: "Sabedoria", value: 3 },
      { label: "Curar", action: { kind: "spell", steps: [{ do: "heal", dice: "2d8+%Sabedoria" }] } },
      { label: "Errada", action: { steps: [{ do: "heal", dice: "1d4+%Nada" }] } },
    ] }] });
    const [, cure, wrong] = sheet.sections[0]!.entries;
    expect(cure!.action!.steps[0]).toMatchObject({ formula: "2d8+%Sabedoria", dice: "2d8+3" });
    expect(wrong!.action!.steps[0]!.wrong).toMatchObject({ why: "name", ref: "Nada" });
    expect(wrong!.action!.steps[0]!.dice).toBeUndefined();
  });

  it("costs by kind and circle, and makes a sheet entry", () => {
    const rules = cleanActionRules({ activations: ["Padrão"], ranges: [{ name: "Médio", distance: 30 }],
      kinds: [{ name: "Magia", resource: "PM", costByCircle: [1, 3, 6], dc: "10+%Sab" }] });
    const a = { kind: "Magia", circle: 2, range: "Médio", resist: { save: "Reflexos", onSuccess: "half" as const }, steps: [{ do: "atk" as const, dice: "6d6", label: "fogo" }] };
    expect(actionCost(a, rules)).toEqual([{ resource: "PM", value: 3 }]);
    expect(actionCost({ ...a, kind: "Poder" }, rules)).toEqual([]);
    const e = entryOfAction(" Bola de Fogo ", a, rules);
    expect(e).toMatchObject({ label: "Bola de Fogo", cost: [{ resource: "PM", value: 3 }], action: { kind: "Magia", circle: 2 } });
    expect(cleanSheet({ format: "criticaltable-sheet", name: "Mago", sections: [{ title: "Magias", entries: [e] }] }).sections[0]!.entries[0]!.action?.steps[0]!.dice).toBe("6d6");
    const lines = actionLines("Bola de Fogo", a, rules, "m");
    expect(lines[0]).toBe("Bola de Fogo");
    expect(lines.join("\n")).toContain("Médio (30 m)");
    expect(lines.join("\n")).toContain("3 PM");
    expect(lines.join("\n")).toContain("10+%Sab");
  });
});
