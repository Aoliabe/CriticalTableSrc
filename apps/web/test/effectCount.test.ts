// An effect's count (its −/+ on the token, ending at 0) and its triggers (on hit, on miss, at its bearer's turn start).
import { describe, expect, it } from "vitest";
import { cleanEffectOptions, fire, formulasOf, putWith, stepCount, triggered, unfire, type Effect, type EffectCounted } from "@criticaltable/shared";
import { cleanAction } from "../src/shared/sheet/action";

const all = [{ id: 1, name: "Defesa", kind: "value" as const }];
const mirror: EffectCounted & { params: { name: string; default: number }[] } = {
  name: "Imagem Espelhada", res: [{ resource: "Defesa", value: "%Bônus", when: "while" }],
  params: [{ name: "Bônus", default: 6 }, { name: "Clarão", default: 0 }], count: "Bônus", step: 2,
  on: [{ when: "missed", count: -2 }, { when: "missed", put: "Ofuscado", if: "Clarão" }],
};
const book: EffectCounted[] = [mirror, { name: "Ofuscado" }, { name: "Vigor", on: [{ when: "turn", end: true }] }];
const find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase());
let n = 0;
const id = () => `id${++n}`;
const on = (vars: Record<string, number>) => putWith({ res: { "1": { v: 10, m: null } }, effects: [] }, { id: id(), name: "Imagem Espelhada", turns: null, by: "gm", vars }, find, all, id);

describe("an effect's count", () => {
  it("is one of its params, with a step and triggers that do something", () => {
    const params = [{ name: "Bônus", default: 6 }];
    expect(cleanEffectOptions({ params, count: "bônus", step: 2, keep: true, on: [{ when: "missed", count: -2 }, { when: "hit" }, { when: "late", end: true }] }))
      .toMatchObject({ count: "Bônus", step: 2, keep: true, on: [{ when: "missed", count: -2 }] });
    expect(cleanEffectOptions({ params, count: "Other", keep: true, on: [{ when: "turn", count: 1 }] })).not.toHaveProperty("count");
    expect(cleanEffectOptions({ params, count: "Other", on: [{ when: "turn", count: 1, end: true }] }).on).toEqual([{ when: "turn", end: true }]);
  });
  it("moves its values with it and ends at 0", () => {
    const b = on({ bônus: 6 });
    expect(b.res["1"]!.v).toBe(16);
    const down = stepCount(b, b.effects[0]!, -2, mirror, all);
    expect(down.n).toBe(4);
    expect(down.res["1"]!.v).toBe(14);
    const gone = stepCount(down, down.effects[0]!, -4, mirror, all);
    expect(gone.effects).toEqual([]);
    expect(gone.res["1"]!.v).toBe(10);
    const kept = stepCount(down, down.effects[0]!, -9, { ...mirror, keep: true }, all);
    expect(kept.n).toBe(0);
    expect(kept.effects).toHaveLength(1);
  });
  it("sends the count's and the triggers' params with a cast", () => {
    expect(formulasOf(mirror)).toEqual(expect.arrayContaining(["%Bônus", "%Clarão"]));
  });
});

describe("triggers", () => {
  it("lose an image to a miss, dazzle the attacker only with the flash, and go back when undone", () => {
    const b = on({ bônus: 6, clarão: 0 });
    const f = fire(b, "missed", find, all);
    expect(f.res["1"]!.v).toBe(14);
    expect(f.put).toEqual([]);
    expect(f.said).toEqual(["Imagem Espelhada: 4"]);
    expect(fire(b, "hit", find, all).was).toEqual([]);
    const back = unfire(f, f.was, find, all);
    expect(back.res["1"]!.v).toBe(16);
    expect(back.effects[0]!.vars).toMatchObject({ bônus: 6 });
    const flash = fire(on({ bônus: 6, clarão: 1 }), "missed", find, all);
    expect(flash.put.map(p => p.name)).toEqual(["Ofuscado"]);
    expect(triggered("Ofuscado", flash.put[0]!.from, { name: "Ofuscado", duration: "1" }, "x", () => 1)).toMatchObject({ name: "Ofuscado", turns: 1, by: "gm" });
  });
  it("end an effect, which an undo brings back", () => {
    const b = putWith({ res: {}, effects: [] }, { id: id(), name: "Vigor", turns: 3, by: "gm" } as Effect, find, all, id);
    const f = fire(b, "turn", find, all);
    expect(f.effects).toEqual([]);
    expect(f.said).toEqual(["Vigor ended"]);
    expect(unfire(f, f.was, find, all).effects.map(e => e.name)).toEqual(["Vigor"]);
  });
});

describe("an action's uses", () => {
  it("are 1 to 99 each round, scene or day", () => {
    expect(cleanAction({ uses: { n: 3, per: "scene" }, steps: [{ do: "say", label: "x" }] })?.uses).toEqual({ n: 3, per: "scene" });
    expect(cleanAction({ uses: { n: 500, per: "day" }, steps: [{ do: "say", label: "x" }] })?.uses).toEqual({ n: 99, per: "day" });
    expect(cleanAction({ uses: { n: 0, per: "day" }, steps: [{ do: "say", label: "x" }] })?.uses).toBeUndefined();
    expect(cleanAction({ uses: { n: 2, per: "week" }, steps: [{ do: "say", label: "x" }] })?.uses).toBeUndefined();
  });
});
