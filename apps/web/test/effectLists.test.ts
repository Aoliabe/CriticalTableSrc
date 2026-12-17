import { describe, expect, it } from "vitest";
import { cleanTableEffects, listedEffect, listedEffects, playEffects, withParams, type ActionList, type TableEffect } from "@criticaltable/shared";

const lists = [{ name: "Perícias", options: [{ name: "Acrobacia" }, { name: "Furtividade" }, { name: "Luta" }] },
               { name: "Ações", options: [{ name: "Padrão" }, { name: "Movimento" }] }] as unknown as ActionList[];

describe("effects naming lists", () => {
  it("a list's name is each of its options; a name on its own wins", () => {
    const e: TableEffect = { name: "Inspirado", mods: [{ rollable: "perícias", value: 2 }, { rollable: "Furtividade", value: 4 }],
      turn: [{ part: "Ações", value: 1 }], res: [{ resource: "PV", value: 1, when: "now" }] } as TableEffect;
    const got = listedEffect(e, lists);
    expect(got.mods).toEqual([{ rollable: "Furtividade", value: 4 }, { rollable: "Acrobacia", value: 2 }, { rollable: "Luta", value: 2 }]);
    expect(got.turn!.map(c => c.part)).toEqual(["Padrão", "Movimento"]);
    expect(got.res).toBe(e.res);
  });

  it("no list named: the same effect; the same inputs: the same array", () => {
    const e = { name: "x", mods: [{ rollable: "@Ataque", value: 1 }] } as TableEffect;
    expect(listedEffect(e, lists)).toBe(e);
    const all = [e];
    expect(listedEffects(all, lists)).toBe(listedEffects(all, lists));
    expect(playEffects({ effects: all, actions: { lists: [] } })).toBe(all);
  });

  it("params: kept clean, their defaults filling what isn't given", () => {
    const [e] = cleanTableEffects([{ name: "Bênção", mods: [{ rollable: "Perícias", value: "%Bônus" }], params: [{ name: "%Bônus", default: 1.4 }, { name: "bônus" }, "Dados"] }]);
    expect(e!.params).toEqual([{ name: "Bônus", default: 1 }, { name: "Dados" }]);
    expect(withParams(undefined, [e])).toEqual({ "bônus": 1 });
    expect(withParams({ "bônus": 3 }, [e])).toEqual({ "bônus": 3 });
    expect(withParams(undefined, [undefined])).toBeUndefined();
  });
});
