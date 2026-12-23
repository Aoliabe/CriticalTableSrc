import { describe, expect, it } from "vitest";
import { cleanActionRules, lendSize, sizeEffect, sizeLent, sizeNamed, tokenSizes, type Resource } from "@criticaltable/shared";

// a system's own sizes: squares, and what each changes in rolls, resources and every option of a list
const all = [{ id: 1, name: "Defesa", kind: "value" }, { id: 2, name: "PV", kind: "bar" }] as unknown as Resource[];
const rules = cleanActionRules({
  sizes: "tamanho",
  lists: [
    { name: "Tamanho", columns: [{ name: "Furt", kind: "mod", to: "Furtividade" }, { name: "Def", kind: "mod", to: "Defesa" }, { name: "Vida", kind: "mod", to: "PV" }, { name: "Todas", kind: "mod", to: "Perícias" }],
      options: [{ name: "Pequeno", value: 0.5, cells: { Furt: 2, Def: 1 } }, { name: "Médio", value: 1 }, { name: "Grande", value: 2, cells: { Furt: "-2", Def: -1, Vida: 10, Todas: 1.4 } }, { name: "Colossal", value: 40, cells: { Vida: -5, Furt: 0, Todas: 3 } }] },
    { name: "Perícias", options: [{ name: "Atletismo" }, { name: "furtividade" }] },
  ],
});
const res = (d: number | null, v: number | null, m: number | null) => ({ 1: { v: d, m: null }, 2: { v, m } });

describe("the system's sizes", () => {
  it("come from the list it names, as whole squares a token may have", () => {
    expect(rules.sizes).toBe("Tamanho");
    expect(tokenSizes(rules)).toEqual([{ name: "Pequeno", cells: 1 }, { name: "Médio", cells: 1 }, { name: "Grande", cells: 2 }, { name: "Colossal", cells: 6 }]);
    expect(sizeNamed(rules, "GRANDE")?.cells).toBe(2);
    expect(cleanActionRules({ lists: rules.lists, sizes: "Outra" }).sizes).toBeUndefined();
    expect(tokenSizes(cleanActionRules({ lists: rules.lists }))).toBeNull();
  });

  it("change rolls, resources and each option of a list; a name on its own wins over the list's", () => {
    expect(sizeEffect(rules, "Grande", all)).toEqual({ name: "Tamanho: Grande", mods: [{ rollable: "Furtividade", value: -2 }, { rollable: "Atletismo", value: 1 }],
      res: [{ resource: "Defesa", value: -1, when: "while", part: "both" }, { resource: "PV", value: 10, when: "while", part: "both" }] });
    expect(sizeEffect(rules, "Colossal", all)?.mods).toEqual([{ rollable: "Atletismo", value: 3 }]);      // Furtividade's own 0
    expect(sizeEffect(rules, "Médio", all)).toBeUndefined();
    expect(sizeEffect(rules, undefined, all)).toBeUndefined();
  });

  it("lend the resources that have a value, and take back what they lent", () => {
    const big = lendSize(res(15, 20, 30), {}, "Grande", rules, all, true);
    expect(big.res).toMatchObject(res(14, 30, 40));
    expect(sizeLent(big, all[1]!)).toEqual({ v: 10, m: 10 });
    const small = lendSize(big.res, big, "Pequeno", rules, all, true);
    expect(small.res).toMatchObject(res(16, 20, 30));
    expect(lendSize(small.res, small, "", rules, all, true)).toMatchObject({ res: res(15, 20, 30), sizeGave: {}, sizeTook: {} });
  });

  it("wait for an empty one, and lend it once", () => {
    const none = lendSize(res(null, null, null), {}, "Grande", rules, all, true);
    expect(none.sizeGave).toEqual({});
    const filled = lendSize(res(15, null, null), none, "Grande", rules, all, false);
    expect(filled).toMatchObject({ res: { 1: { v: 14 } }, sizeGave: { 1: -1 } });
    expect(lendSize(filled.res, filled, "Grande", rules, all, false)).toMatchObject({ res: { 1: { v: 14 } }, sizeGave: { 1: -1 } });
    expect(lendSize(res(null, null, null), filled, "Grande", rules, all, false).sizeGave).toEqual({});
  });
});
