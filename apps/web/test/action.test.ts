import { describe, expect, it } from "vitest";
import { actionOf, cleanAction, rolledSteps, stepAim } from "../src/shared/sheet/action";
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
});
