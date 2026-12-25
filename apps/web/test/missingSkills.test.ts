import { describe, expect, it } from "vitest";
import { cleanActionRules, missingRolls, renamedInMissing } from "@criticaltable/shared";
import { cleanSheet, jsonRollables, liveSheet, numberOnSheet, withMissing } from "../src/shared/sheet/json";

const rules = cleanActionRules({ lists: [
  { name: "Atributo", options: [{ name: "Força" }, { name: "Destreza" }] },
  { name: "Perícias", missing: "floor(%Nível/2)+%Atributo", columns: [{ name: "Atributo", kind: "list", list: "Atributo" }], options: [
    { name: "Atletismo", cells: { Atributo: "Força" } }, { name: "Furtividade", cells: { Atributo: "Destreza" } },
    { name: "Iniciativa", cells: { Atributo: "Destreza" } }, { name: "Misticismo" }, { name: "Vontade", cells: { Atributo: "Sabedoria" } }] }] });
const sheet = (...more: object[]) => cleanSheet({ name: "Orc", sections: [{ title: "All", entries: [
  { label: "Nível", value: 7 }, { label: "Força", value: 4 }, { label: "Destreza", value: 1 }, ...more] }] });
const live = (s: ReturnType<typeof sheet>, fx: Parameters<typeof liveSheet>[1] = []) => liveSheet(withMissing(s, missingRolls(rules)), fx).sheet;
const roll = (s: ReturnType<typeof sheet>, label: string) => jsonRollables(s).filter(r => r.label === label);

describe("a skill the sheet doesn't list", () => {
  it("is rolled as the system's list says", () => {
    const s = live(sheet());
    expect(roll(s, "Atletismo")).toMatchObject([{ roll: "1d20+7", missing: true }]);
    expect(numberOnSheet(s, "atletismo")).toBe(7);
    expect(roll(s, "Iniciativa")[0]).toMatchObject({ kind: "initiative", roll: "1d20+4" });
    expect(s.sections[0]!.entries.length).toBe(3);                              // nothing new shows on it
  });
  it("has no roll without its cell, or without what the cell names on the sheet", () => {
    const s = live(sheet());
    for (const x of ["Misticismo", "Vontade"]) { expect(roll(s, x)).toEqual([]); expect(numberOnSheet(s, x)).toBeUndefined(); }
  });
  it("gives way to the one the sheet lists", () => {
    const s = live(sheet({ label: "atletismo", roll: "+12" }));
    expect(jsonRollables(s).filter(r => /atletismo/i.test(r.label)).map(r => r.roll)).toEqual(["1d20+12"]);
  });
  it("isn't hidden by a power or an attack of its name, and formulas mean the skill", () => {
    const with_ = (extra: object[]) => cleanSheet({ name: "Orc", sections: [
      { title: "Poderes", kind: "Poder", entries: [{ label: "Atletismo", text: "A power", value: 1 }, { label: "Climb", text: "x" }] },
      { title: "Ataques", entries: [{ label: "Furtividade", kind: "attack", roll: "+9", damage: "1d6" }] },
      { title: "All", entries: [{ label: "Nível", value: 7 }, { label: "Força", value: 4 }, { label: "Destreza", value: 1 }, { label: "Test", roll: "1d6+%Atletismo" }, ...extra] }] });
    const s = live(with_([]));
    expect(roll(s, "Atletismo").map(r => r.roll)).toEqual(["1d20+7"]);
    expect(roll(s, "Furtividade").filter(r => r.kind === "roll")).toMatchObject([{ roll: "1d20+4", missing: true }]);
    expect(roll(s, "Test")[0]!.roll).toBe("1d6+7");
    expect([numberOnSheet(s, "Atletismo"), numberOnSheet(s, "Atletismo", true), numberOnSheet(s, "Climb")]).toEqual([7, undefined, 0]);
    const own = live(with_([{ label: "Atletismo", roll: "+12" }]));                  // listed after the power: still the skill
    expect([roll(own, "Atletismo").map(r => r.roll), roll(own, "Test")[0]!.roll]).toEqual([["1d20+12"], "1d6+12"]);
  });
  it("takes a power's change, and formulas may name it", () => {
    const s = live(sheet({ label: "Armor", check: true, on: true, passive: { changes: [{ to: "Atletismo, Furtividade", add: -2 }] } }, { label: "Climb", roll: "1d6+%Atletismo" }));
    expect(["Atletismo", "Furtividade"].map(x => roll(s, x)[0]!.roll)).toEqual(["1d20+5", "1d20+2"]);
    expect(roll(s, "Climb")[0]!.roll).toBe("1d6+5");
    expect(s.sections[0]!.entries.find(e => e.label === "Armor")!.changeWrong).toBeUndefined();
  });
  it("follows an effect on its attribute", () => {
    expect(roll(live(sheet(), [{ ref: "Força", part: "value", name: "Bull", n: 2 }]), "Atletismo")[0]!.roll).toBe("1d20+9");
  });
  it("leaves a sheet alone when no list says how", () => {
    const s = sheet();
    expect(withMissing(s, missingRolls(cleanActionRules({ lists: [{ name: "Perícias", options: [{ name: "Atletismo" }] }] })))).toBe(s);
  });
});

describe("the list's formula", () => {
  it("takes number cells, and follows a renamed column", () => {
    const r = cleanActionRules({ lists: [{ name: "Skills", missing: "%{Base bonus}+%Level", columns: [{ name: "Base bonus", kind: "number" }], options: [{ name: "Climb", cells: { "Base bonus": -2 } }] }] });
    expect(missingRolls(r)).toEqual([{ name: "Climb", formula: "(-2)+%Level" }]);
    expect(renamedInMissing("%{Base bonus}+%Level", "Base bonus", "Base")).toBe("%{Base}+%Level");
  });
});

it("a list of names changes those the sheet has, and notes the others", () => {
  const s = liveSheet(sheet({ label: "Armor", passive: { changes: [{ to: "Força, Voar", add: 2 }] } }), []).sheet.sections[0]!.entries;
  expect(s.find(e => e.label === "Força")!.value).toBe(6);
  expect(s.find(e => e.label === "Armor")!.changeWrong).toMatchObject([{ why: "name", ref: "Voar" }]);
});
