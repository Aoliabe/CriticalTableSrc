// actionSaves.test.ts — what an action says for the effects it puts on: who resists, what's left on who does, what it costs each turn.
import { describe, expect, it } from "vitest";
import { cleanSystem } from "@criticaltable/shared";
import { cleanAction, saidInLibrary, upkeepOf } from "../src/shared/sheet/action";

const sleep = { resist: { save: "Will" }, resisted: "Drowsy", upkeep: [{ resource: "MP", formula: "1" }], steps: [{ do: "effect", label: "Asleep" }] };

describe("an action's save and costs", () => {
  it("are kept when read", () => {
    const a = cleanAction(sleep)!;
    expect(a.resisted).toBe("Drowsy");
    expect(a.upkeep).toEqual([{ resource: "MP", formula: "1" }]);
    a.upkeep![0]!.value = 1;
    expect(upkeepOf(a)).toEqual([{ resource: "MP", value: 1, each: true }]);
  });
  it("are found by the action's name", () => {
    const { actions } = cleanSystem({ actions: { library: [{ label: "Sleep", action: sleep }] } } as any);
    const said = saidInLibrary(actions, "sleep", () => 0)!;
    expect(said.resist?.save).toBe("Will");
    expect(said.resisted).toBe("Drowsy");
    expect(said.costs).toEqual([expect.objectContaining({ resource: "MP", value: 1, each: true })]);
    expect(saidInLibrary(actions, "nothing", () => 0)).toBeUndefined();
  });
  it("aren't an effect's", () => {
    const { effects, actions } = cleanSystem({ effects: [{ name: "Asleep", mods: [], save: "Will", onSave: "Drowsy", cost: [{ resource: "MP", value: 1 }] }] } as any);
    for (const k of ["save", "onSave", "cost"]) expect(effects[0]).not.toHaveProperty(k);
    expect(actions.library).toEqual([]);
  });
});
