// effectMoves.test.ts — saves and costs written on effects (systems from before) go to the actions that put those effects on.
import { describe, expect, it } from "vitest";
import { cleanSystem, movedToActions, withMoved } from "@criticaltable/shared";
import { cleanAction, saidInLibrary, upkeepOf } from "../src/shared/sheet/action";

const old = {
  effects: [
    { name: "Asleep", mods: [], save: "Will", onSave: "Drowsy", cost: [{ resource: "MP", value: 1, each: true }] },
    { name: "Cursed", mods: [], save: "Fortitude", cost: [{ resource: "MP", value: 2 }] },
    { name: "Drowsy", mods: [] },
  ],
  actions: { library: [
    { label: "Sleep", action: { cost: [{ resource: "MP", formula: "1" }], steps: [{ do: "effect", label: "Asleep" }] } },
    { label: "Lullaby", action: { resist: { save: "Reflex", onSuccess: "none" }, steps: [{ do: "effect", label: "Asleep" }] } },
  ] },
};
const act = (s: ReturnType<typeof cleanSystem>, label: string) => s.actions.library.find(x => x.label === label)?.action as any;

describe("effects' saves and costs, moved to actions", () => {
  const now = cleanSystem(old as any);
  it("leave the effects", () => {
    for (const e of now.effects) for (const k of ["save", "onSave", "cost"]) expect(e).not.toHaveProperty(k);
  });
  it("go to the actions that put them on, which keep what they say", () => {
    expect(act(now, "Sleep")).toMatchObject({ resist: { save: "Will" }, resisted: "Drowsy", cost: [{ resource: "MP", formula: "1" }], upkeep: [{ resource: "MP", formula: "1" }] });
    expect(act(now, "Lullaby").resist).toEqual({ save: "Reflex", onSuccess: "none" });
  });
  it("make an action for an effect none puts on", () => {
    expect(act(now, "Cursed")).toMatchObject({ resist: { save: "Fortitude" }, cost: [{ resource: "MP", formula: "2" }], steps: [{ do: "effect", label: "Cursed" }] });
    expect(now.actions.library).toHaveLength(3);
  });
  it("change nothing the second time", () => expect(cleanSystem(now)).toEqual(now));
  it("only add what a table's action lacks", () => {
    const table = { ...now.actions, library: [{ label: "cursed", action: { resist: { save: "Will" }, steps: [] } }] };
    const out = withMoved(table as any, movedToActions({ lists: [], kinds: [], library: [] }, old.effects).library);
    expect(out.library.map(x => x.label)).toEqual(["cursed", "Asleep"]);
    expect((out.library[0]!.action as any).resist).toEqual({ save: "Will" });
  });
  it("are found by the action's name", () => {
    const said = saidInLibrary(now.actions, "sleep", () => 0)!;
    expect(said.resist?.save).toBe("Will");
    expect(said.resisted).toBe("Drowsy");
    expect(said.costs).toEqual(expect.arrayContaining([expect.objectContaining({ resource: "MP", value: 1, each: true })]));
    expect(saidInLibrary(now.actions, "nothing", () => 0)).toBeUndefined();
  });
});

describe("an action's upkeep and what's left on who resists", () => {
  it("are kept when read", () => {
    const a = cleanAction({ resist: { save: "Will" }, resisted: "Drowsy", upkeep: [{ resource: "MP", formula: "1" }], steps: [{ do: "effect", label: "Asleep" }] })!;
    expect(a.resisted).toBe("Drowsy");
    expect(a.upkeep).toEqual([{ resource: "MP", formula: "1" }]);
    a.upkeep![0]!.value = 1;
    expect(upkeepOf(a)).toEqual([{ resource: "MP", value: 1, each: true }]);
  });
});
