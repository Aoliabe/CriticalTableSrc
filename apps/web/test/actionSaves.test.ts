// actionSaves.test.ts — what an action says for the effects it puts on: who resists, what's left on who does, what it costs each turn.
import { describe, expect, it } from "vitest";
import { cleanSystem } from "@criticaltable/shared";
import { cleanAction, kindFilled, holdOf, saidInLibrary, stepAim, upkeepOf } from "../src/shared/sheet/action";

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
  it("is held by its caster as it says, or as its duration names", () => {
    const { actions, holds } = cleanSystem({ holds: [{ name: "Sustentada", max: 1, over: "refuse" }, { name: "Concentration", max: 1, over: "oldest", down: true }],
      actions: { kinds: [{ name: "Magia", fields: [{ name: "Duração", type: "text", role: "duration" }], costs: [] }], library: [{ label: "Bless", action: { hold: "concentration", steps: [{ do: "effect", label: "Blessed" }] } }] } } as any);
    const lasting = (d: string, more = {}) => cleanAction({ kind: "Magia", fields: { Duração: d }, steps: [{ do: "effect", label: "X" }], ...more });
    expect(holdOf(actions, holds, lasting("sustentada"))).toBe("Sustentada");
    expect(holdOf(actions, holds, lasting("Cena"))).toBeUndefined();
    expect(holdOf(actions, holds, lasting("Concentration, up to 1 minute", { hold: "Concentration" }))).toBe("Concentration");
    expect(holdOf(actions, holds, lasting("Cena", { hold: "Unknown" }))).toBeUndefined();
    expect(saidInLibrary(actions, "bless", () => 0, holds)!.hold).toBe("Concentration");
  });
  it("a step may ask no save, an attack's then rolls to hit", () => {
    const a = cleanAction({ resist: { save: "Will" }, steps: [{ do: "atk", dice: "2d6" }, { do: "atk", dice: "2d6", save: false }, { do: "effect", label: "Asleep", save: false }, { do: "say", label: "Hush", save: false }, { do: "heal", dice: "1d4", save: true }] })!;
    expect(a.steps.map(s => s.save)).toEqual([undefined, false, false, undefined, undefined]);
    const [asks, none, effect] = a.steps.map(s => stepAim(s, a)!);
    expect([asks!.save, none!.save, effect!.save]).toEqual([undefined, false, false]);
    expect([asks!.setup?.test, none!.setup?.test]).toEqual([false, undefined]);
  });
  it("a kind's step may ask none either", () => {
    const { actions } = cleanSystem({ actions: { kinds: [{ name: "Spell", fields: [], costs: [], steps: [{ do: "effect", effect: "Asleep" }, { do: "effect", effect: "Slowed", save: false }, { do: "say", label: "x", save: false }] }] } } as any);
    expect(actions.kinds[0]!.steps!.map(s => s.save)).toEqual([undefined, false, undefined]);
    expect(kindFilled(cleanAction({ kind: "Spell", steps: [] })!, actions).steps.map(s => s.save)).toEqual([undefined, false, undefined]);
  });
  it("aren't an effect's", () => {
    const { effects, actions } = cleanSystem({ effects: [{ name: "Asleep", mods: [], save: "Will", onSave: "Drowsy", cost: [{ resource: "MP", value: 1 }] }] } as any);
    for (const k of ["save", "onSave", "cost"]) expect(effects[0]).not.toHaveProperty(k);
    expect(actions.library).toEqual([]);
  });
});
