// What powers change in their own sheet's numbers (shared/sheet/changes.ts), worked out by liveSheet: the sheet itself stays as written.
import { describe, expect, it } from "vitest";
import { changesText, cleanChanges, readChanges } from "../src/shared/sheet/changes";
import { liveSheet, parseSheetJson, resourceGiven, reworkAction, type SheetFx } from "../src/shared/sheet/json";
import { turnChange, withEdits } from "../src/shared/sheet/jsonEdits";

const sheetWith = (...powers: object[]) => parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "Ana", sections: [
  { title: "Attributes", entries: [{ label: "Strength", value: 14 }, { label: "Dexterity", value: 10 }, { label: "Mod", value: 3, roll: "+3" }] },
  { title: "Numbers", entries: [{ label: "StrMod", value: "=floor((%Strength-10)/2)" }, { label: "HP", value: 20, max: 20 }, { label: "Speed", value: "9m" }] },
  { title: "Skills", entries: [{ label: "Fight", roll: "=1d20+%StrMod" }, { label: "Stealth", roll: "+4" }] },
  { title: "Attacks", entries: [{ label: "Sword", kind: "attack", roll: "+5", damage: "1d8+2" }, { label: "Bow", kind: "attack", roll: "+3", damage: "1d6" }] },
  { title: "Powers", entries: powers },
] }));
const power = (changes: unknown, more: object = {}, own: object = {}) => ({ label: "Power", ...own, passive: { changes, ...more } });
const on = (s: ReturnType<typeof sheetWith>, fx: SheetFx[] = []) => {
  const all = liveSheet(s, fx).sheet.sections.flatMap(x => x.entries);
  return (label: string) => all.find(e => e.label === label)!;
};

describe("a power's changes", () => {
  it("add to a number, and flow into the formulas that use it; the sheet stays as written", () => {
    const s = sheetWith(power([{ to: "Strength", add: "+4" }])), e = on(s);
    expect([e("Strength").value, e("StrMod").value, e("Fight").roll]).toEqual([18, 4, "1d20+4"]);
    expect(s.sections[0]!.entries[0]!.value).toBe(14);
  });
  it("set a number, and may name what it was", () => {
    expect(on(sheetWith(power([{ to: "Dexterity", set: 19 }])))("Dexterity").value).toBe(19);
    expect(on(sheetWith(power([{ to: "Strength", set: "max(%Strength,12)" }])))("Strength").value).toBe(14);
    expect(on(sheetWith(power([{ to: "Speed", set: "12m" }])))("Speed").value).toBe("12m");
  });
  it("a wild shape: many at once, set first, then added", () => {
    const e = on(sheetWith(power([{ to: "Strength", add: 2 }, { to: "Strength", set: 18 }, { to: "Dexterity", set: 14 }, { to: "HP", add: 10 }])));
    expect([e("Strength").value, e("Dexterity").value, e("HP").max, e("HP").value]).toEqual([20, 14, 30, 20]);
  });
  it("reach a section, several names, an attack's damage with dice", () => {
    const e = on(sheetWith(power([{ to: "Skills", add: 2 }, { to: "Attacks", add: "1d6", part: "damage" }, { to: "Sword, Bow", add: 1 }])));
    expect([e("Fight").roll, e("Stealth").roll, e("Sword").damage, e("Bow").damage, e("Sword").roll, e("Bow").roll]).toEqual(["1d20+4", "+6", "1d8+2+1d6", "1d6+1d6", "+6", "+4"]);
  });
  it("follow what's chosen on the power, and the roll that is the number goes along", () => {
    const e = on(sheetWith(power([{ to: "%Which", add: 2 }], {}, { action: { kind: "Power", fields: { Which: "Mod" } } })));
    expect([e("Mod").value, e("Mod").roll]).toEqual([5, "+5"]);
  });
  it("count only while the power's box is on", () => {
    expect(on(sheetWith(power([{ to: "Strength", add: 2 }], {}, { check: true, on: false })))("Strength").value).toBe(14);
    expect(on(sheetWith(power([{ to: "Strength", add: 2 }], {}, { check: true, on: true })))("Strength").value).toBe(16);
  });
  it("of one group only the biggest counts, effects included", () => {
    const two = sheetWith(power([{ to: "Strength", add: 2 }], { group: "belt" }), { label: "Other", passive: { changes: [{ to: "Strength", add: 4 }], group: "Belt" } });
    expect(on(two)("Strength").value).toBe(18);
    expect(on(two, [{ ref: "Strength", part: "value", name: "Bull", n: 6, group: "belt" }])("Strength").value).toBe(20);
    expect(on(two, [{ ref: "Strength", part: "value", name: "Bull", n: 1 }])("Strength").value).toBe(19);
  });
  it("one that can't be made is noted on the power, the others are made", () => {
    const e = on(sheetWith(power([{ to: "Strenght", add: 2 }, { to: "Dexterity", add: 2 }, { to: "Strength", add: "1d4" }])));
    expect(e("Dexterity").value).toBe(12);
    expect(e("Power").changeWrong?.map(w => [w.to, w.why])).toEqual([["Strenght", "name"], ["Strength", "dice"]]);
    expect(on(sheetWith(power([{ to: "Strength", add: "%StrMod" }])))("Power").changeWrong?.length).toBe(1);   // in a circle
  });
  it("aren't added twice when an action is worked out again", () => {
    const s = sheetWith(power([{ to: "Strength", add: 4 }]), { label: "Bolt", action: { steps: [{ do: "atk", dice: "1d6+%Strength" }] } });
    const live = liveSheet(s, []).sheet, bolt = live.sections[4]!.entries[1]!;
    expect(bolt.action!.steps[0]!.dice).toBe("1d6+18");
    expect(reworkAction(live, [], bolt, bolt.action!)!.steps[0]!.dice).toBe("1d6+18");
  });
  it("say how much of a resource is theirs", () => {
    const s = sheetWith(power([{ to: "HP", add: 10 }]));
    expect(resourceGiven(s, liveSheet(s, []).sheet, { id: 1, name: "hp", kind: "bar" } as never)).toEqual({ v: 0, m: 10 });
  });
});

describe("typed changes", () => {
  it("are read a line each and written back the same", () => {
    const lines = "Strength +2\nDexterity = 19\nHP (max) +10\nFight - Sword -1\nStealth +if(%Level>=5,2,1)\nSkills + 1";
    expect(readChanges(lines).map(c => [c.to, c.add ?? c.set, c.part])).toEqual([["Strength", "+2", undefined], ["Dexterity", "19", undefined], ["HP", "+10", "max"], ["Fight - Sword", "-1", undefined],
      ["Stealth", "+if(%Level>=5,2,1)", undefined], ["Skills", "+ 1", undefined]]);
    expect(changesText(cleanChanges("Strength +2\nDexterity = 19\nHP (max) +10\nnothing here"))).toBe("Strength +2\nDexterity = 19\nHP (max) +10");
  });
  it("are the character's own edits too, and one of a word is on at a time", () => {
    const s = sheetWith({ label: "Bear", check: true, on: true, passive: { changes: "Strength = 19", one: "Form" } }, { label: "Cat", check: true, on: false });
    const edited = withEdits(s, { "Powers/Cat|changes": "Dexterity +5", "Powers/Cat|one": "form" });
    expect(turnChange(edited, "Powers/Cat", true)).toEqual({ "Powers/Cat|on": true, "Powers/Bear|on": false });
    const cat = liveSheet(withEdits(s, { "Powers/Cat|changes": "Dexterity +5", "Powers/Cat|on": true }), []).sheet;
    expect(cat.sections[0]!.entries.map(e => e.value)).toEqual([19, 15, 3]);
    expect(turnChange(edited, "Powers/Bear", false)).toEqual({ "Powers/Bear|on": false });
  });
  it("come with a saved action: off on a sheet made elsewhere, on when picked", () => {
    const withKind = (...entries: object[]) => parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "Ana", sections: [{ title: "Powers", kind: "Power", entries }] }));
    const library = [{ label: "Tough", action: { kind: "Power" }, passive: { changes: [{ to: "HP", add: 5 }] } }], rules = { lists: [], kinds: [], library } as never;
    const file = withEdits(withKind({ label: "Tough", from: "Tough" }), {}, rules).sections[0]!.entries[0]!;
    expect([file.check, !!file.on, file.passive?.changes?.length]).toEqual([true, false, 1]);
    const picked = withEdits(withKind(), { "Powers/+a|new": "", "Powers/+a|label": "Tough", "Powers/+a|from": "Tough" }, rules).sections[0]!.entries[0]!;
    expect([picked.check, picked.on, picked.action?.steps?.length ?? 0]).toEqual([true, true, 0]);
  });
});
