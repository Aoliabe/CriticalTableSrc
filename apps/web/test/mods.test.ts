import { cleanActionRules } from "@criticaltable/shared";
import { describe, expect, it } from "vitest";
import { cleanSheet, liveSheet } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { modded, modsFor } from "../src/shared/sheet/mods";

const rules = cleanActionRules({
  lists: [],
  kinds: [
    { name: "Mod", fields: [{ name: "Fits", type: "text" }], costs: [] },
    { name: "Armor", check: true, mods: [{ kind: "Mod", field: "Fits", is: "%Type, Any" }], costs: [],
      fields: [{ name: "Type", type: "text" }, { name: "Defense", type: "number" }, { name: "Penalty", type: "number" }, { name: "Slots", type: "number" }] },
    { name: "Attack", mods: [{ kind: "Mod", field: "Fits", is: "Weapon, Any" }], costs: [], steps: [{ do: "atk", hit: "%Bonus", dice: "%Damage", extra: "%Extra" }],
      fields: [{ name: "Bonus", type: "formula" }, { name: "Damage", type: "dice" }, { name: "Extra", type: "dice", default: "0" }] },
  ],
  library: [
    { label: "Reinforced", text: "+1 Defense", action: { kind: "Mod", fields: { Fits: "Light armor, Shield" } }, passive: { fields: { Defense: "+1", Penalty: "+1" } } },
    { label: "Guardian", action: { kind: "Mod", fields: { Fits: "Shield, Weapon" } }, passive: { changes: [{ to: "Fortitude", add: "2" }] } },
    { label: "Sure", action: { kind: "Mod", fields: { Fits: "Weapon" } }, passive: { fields: { Bonus: "+1", Extra: "+1d6" } } },
    { label: "Fitted", action: { kind: "Mod", fields: { Fits: "Light armor" } }, passive: { fields: { Penalty: "=max(0,%Penalty-1)", Slots: "=max(min(1,%Slots),%Slots-1)" } } },
    { label: "Icy", action: { kind: "Mod", fields: { Fits: "Weapon" } }, passive: { fields: { Extra: "+2[cold]" } } },
    { label: "Golden", text: "Shiny", action: { kind: "Mod", fields: { Fits: "Any" } } },
  ],
});
const sheet = () => {
  const r = cleanSheet({ format: "criticaltable-sheet", version: 1, name: "X", sections: [
    { title: "Saves", entries: [{ label: "Fortitude", value: 3 }, { label: "AC", value: "=10+%{Armor.Defense}" }] },
    { title: "Armor", kind: "Armor", fields: [{ name: "Defense", type: "number", total: true }, { name: "Penalty", type: "number", total: true }, { name: "Slots", type: "number", total: "all" }], entries: [
      { label: "Leather", action: { kind: "Armor", fields: { Type: "Light armor", Defense: 2, Slots: 2 } }, mods: ["Reinforced"] },
      { label: "Shield", check: true, on: false, action: { kind: "Armor", fields: { Type: "Shield", Defense: 1, Slots: 1 } }, mods: ["Guardian"] }] },
    { title: "Attacks", kind: "Attack", entries: [{ label: "Sword", action: { kind: "Attack", fields: { Bonus: "=1+1", Damage: "1d8" } }, mods: ["Sure", "Homemade"] }] },
    { title: "Gear", fields: [{ name: "Worn", type: "check", total: true }, { name: "Weight", type: "number", total: "all" }], entries: [
      { label: "Ring", cells: { Worn: true, Weight: 1 } }, { label: "Rope", cells: { Weight: 2 }, check: true, on: false }] },
  ] }, rules);
  return r;
};
const live = (values = {}) => liveSheet(withEdits(sheet(), values, rules), []).sheet;
const at = (s: ReturnType<typeof live>, id: string) => s.sections.flatMap(x => x.entries).find(e => (e as { id?: string }).id === id)!;
const fort = "Saves/Fortitude", ac = "Saves/AC", leather = "Armor/Leather", shield = "Armor/Shield", sword = "Attacks/Sword";

describe("mods", () => {
  it("adds to numbers, formulas and dice", () => {
    expect(modded(2, "+1")).toBe(3);
    expect(modded(undefined, "-1")).toBe(-1);
    expect(modded("=1+%Str", "+2")).toBe("=(1+%Str)+2");
    expect(modded("0", "+1d6")).toBe("1d6");
    expect(modded("1d8", "+1d6")).toBe("1d8+1d6");
    expect(modded(20, "18")).toBe(18);
  });
  it("offers those that fit the entry", () => {
    const s = sheet(), names = (sec: number, i: number) => modsFor(rules, s.sections[sec]!.kind, s.sections[sec]!.entries[i]!).map(x => x.label);
    expect(names(1, 0)).toEqual(["Reinforced", "Fitted", "Golden"]);
    expect(names(1, 1)).toEqual(["Reinforced", "Guardian", "Golden"]);
    expect(names(2, 0)).toEqual(["Guardian", "Sure", "Icy", "Golden"]);
  });
  it("changes its entry's fields, once, keeping what's written; the box leaves it out of a total, not of an \"all\" one", () => {
    const s = live(), l = at(s, leather);
    expect(l.cells).toMatchObject({ Defense: 3, Penalty: 1 });
    expect(l.written).toEqual({ Defense: 2, Penalty: "" });
    expect(s.sections[1]!.totals).toEqual({ Defense: 3, Penalty: 1, Slots: 3 });
    expect(at(s, ac).value).toBe(13);
    expect(liveSheet(s, []).sheet.sections[1]!.totals).toEqual({ Defense: 3, Penalty: 1, Slots: 3 });
    expect(live({ [`${leather}|on`]: false }).sections[1]!.totals).toEqual({ Defense: 0, Penalty: 0, Slots: 3 });
  });
  it("a change may name its own field, as it was", () => {
    expect(at(live({ [`${leather}|mods`]: "Fitted" }), leather).cells).toMatchObject({ Penalty: 0, Slots: 1 });
    expect(at(live({ [`${leather}|mods`]: "Reinforced\nReinforced\nFitted" }), leather).cells).toMatchObject({ Defense: 3, Penalty: 0 });
    expect(at(live({ [`${sword}|mods`]: "Sure\nIcy" }), sword).action!.fields).toMatchObject({ Extra: "1d6+2[cold]" });
  });
  it("gives the sheet its changes while its entry counts", () => {
    expect(at(live(), fort).value).toBe(3);
    expect(at(live({ [`${shield}|on`]: true }), fort).value).toBe(5);
  });
  it("puts attack bonuses and extra dice on an attack, and keeps names the system doesn't know", () => {
    const e = at(live(), sword);
    expect(e.action!.fields).toMatchObject({ Bonus: "=(1+1)+1", Extra: "1d6" });
    expect(e.mods!.map(m => m.label)).toEqual(["Sure", "Homemade"]);
  });
  it("is put on and taken off by name", () => {
    expect(at(live({ [`${leather}|mods`]: "Golden" }), leather)).toMatchObject({ mods: [{ label: "Golden", text: "Shiny" }], cells: { Defense: 2 } });
    expect(at(live({ [`${leather}|mods`]: "" }), leather).mods).toBeUndefined();
  });
  it("counts a column's ticked boxes", () => expect(live().sections[3]!.totals).toEqual({ Worn: 1, Weight: 3 }));
});
