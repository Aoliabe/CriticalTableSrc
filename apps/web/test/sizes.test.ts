import { describe, expect, it } from "vitest";
import { cleanActionRules, cleanEffectOptions, lendSize, sizedBy, sizeEffect, sizeLent, sizeNamed, tokenSizes, type Resource } from "@criticaltable/shared";
import { effectBonus } from "../src/shared/effectMods";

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

  it("may count only for some rolls: an attack tag, or a pinned list's options", () => {
    const some = cleanActionRules({ sizes: "Tamanho", lists: [
      { name: "Tamanho", columns: [{ name: "Man", kind: "mod", to: "Teste", for: "Manobra" }, { name: "Longe", kind: "mod", to: "Luta", for: "Ranged" }, { name: "Luta", kind: "mod", to: "Luta" }],
        options: [{ name: "Grande", value: 2, cells: { Man: 2, Longe: -4, Luta: 1 } }] },
      { name: "Teste", options: [{ name: "Luta" }, { name: "Atuação" }] },
      { name: "Manobra", pin: true, options: [{ name: "Agarrar" }, { name: "Derrubar" }] },
    ] });
    const size = sizeEffect(some, "Grande", all)!, on = [{ id: "s", name: size.name }] as any;
    expect(size.mods).toContainEqual({ rollable: "Luta", value: 2, only: ["Agarrar", "Derrubar"] });
    expect(effectBonus(on, [size], ["Luta"]).bonus).toBe(1);
    expect(effectBonus(on, [size], ["Luta"], []).bonus).toBe(0);
    expect(effectBonus(on, [size], ["Luta", "Atuação"], ["agarrar"]).bonus).toBe(2);
    expect(effectBonus(on, [size], ["Luta"], ["Ranged"]).bonus).toBe(-4);
    expect(effectBonus(on, [size], ["Vontade"], ["Agarrar"]).bonus).toBe(0);
  });

  it("are set and moved by effects, within the list", () => {
    const book = [{ name: "Maior", size: 1 }, { name: "Dobro", size: 2, group: "g" }, { name: "Triplo", size: 3, group: "g" }, { name: "Menor", size: -1 }, { name: "Forma", size: "pequeno" }].map(e => ({ mods: [], ...e }));
    const with_ = (names: string[], t: object = {}, a = rules) => sizedBy({ size: 1, sizeName: "Médio", res: {}, ...t } as any, { effects: names.map(name => ({ name })) as any }, a, book, all);
    expect(with_(["Maior"])).toMatchObject({ size: 2, sizeName: "Grande", sizeOwn: { size: 1, sizeName: "Médio" } });
    expect(with_(["Maior", "Maior", "Menor"])).toEqual({ sizeOwn: { size: 1, sizeName: "Médio" } });
    expect(with_(["Dobro", "Triplo", "Menor", "Menor"], {}, rules)).toMatchObject({ sizeName: "Colossal" });
    expect(with_(["Forma", "Maior"], { sizeName: "Grande", size: 2 })).toMatchObject({ size: 1, sizeName: "Médio" });
    expect(with_(["Menor"], { sizeName: "Pequeno" })).toEqual({ sizeOwn: { size: 1, sizeName: "Pequeno" } });
    expect(with_(["Maior"], { sizeName: undefined })).toMatchObject({ sizeName: "Grande" });              // one square: Médio, not Pequeno
    expect(with_(["Outro"])).toEqual({});
    expect(with_([], { size: 2, sizeName: "Grande", sizeOwn: { size: 1, sizeName: "" } })).toMatchObject({ size: 1, sizeName: "", sizeOwn: null });
    expect(with_(["Dobro", "Forma"], { sizeName: undefined }, cleanActionRules({}))).toMatchObject({ size: 3, sizeName: "" });     // no list: squares
    expect([1, "+1", "−2", "Grande", 0, "", 50, null].map(size => cleanEffectOptions({ size }).size)).toEqual([1, 1, -2, "Grande", undefined, undefined, 9, undefined]);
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
