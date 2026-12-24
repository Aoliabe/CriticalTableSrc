// What effects on every attack ("Attack rolls", "Damage rolls") do to the attacks of a sheet's actions (json.ts settle).
import { describe, expect, it } from "vitest";
import { cleanTableEffects } from "@criticaltable/shared";
import { asAttack, everyFx, sheetFx } from "../src/shared/effectMods";
import { stepAim, withOptions } from "../src/shared/sheet/action";
import { cleanSheet, liveSheet, reworkAction } from "../src/shared/sheet/json";

const HIT = ["Attack rolls"], DMG = ["Damage rolls"], both = (n: number, more: object = {}) => ({ mods: [{ rollable: "Attack rolls", value: n }, { rollable: "Fight", value: n }], ...more });
const book = cleanTableEffects([
  { name: "Bless", mods: [{ rollable: "Attack rolls", value: 1 }, { rollable: "Damage rolls", value: 1 }] },
  { name: "Grabbed", ...both(-2, { group: "Hold" }) }, { name: "Netted", ...both(-2, { group: "Hold" }) }, { name: "Blind", ...both(-5) },
  { name: "Clumsy", group: "Hold", mods: [{ rollable: "Fight", value: -5 }] },
  { name: "Song", mods: [{ rollable: "Fight", value: 2 }, { rollable: "Attack rolls", value: -2 }] },
  { name: "Rage", mods: [{ rollable: "Fight", value: 2 }, { rollable: "Damage rolls", value: 2 }] },
  { name: "Smite", mods: [{ rollable: "Damage rolls", value: "1d8" }, { rollable: "Damage rolls", value: "1d6", type: "fire" }] },
  { name: "Luck die", mods: [{ rollable: "Attack rolls", value: "1d4" }] },
]);
const fields = { Skill: "%Fight", Bonus: 1 };
const sheet = cleanSheet({ name: "Ana", sections: [{ title: "", entries: [
  { label: "Str", value: 3 }, { label: "Fight", roll: "+7" }, { label: "Aim", roll: "+4" },
  { label: "Sword", action: { fields, steps: [{ do: "atk", hit: "%Skill+%Bonus", dice: "1d8+%Str" }, { do: "heal", dice: "1d4" }], options: [{ name: "Strong", cost: "1", max: 3, dice: "1d6", step: "atk" }] } },
  { label: "Bow", action: { fields: { Skill: "%Aim", Bonus: 0 }, steps: [{ do: "atk", hit: "%Skill+%Bonus", dice: "1d6" }] } },
  { label: "Written", action: { steps: [{ do: "atk", hit: "+5", dice: "2d6" }] } },
  { label: "Fireball", action: { steps: [{ do: "atk", dice: "6d6" }] } },
  { label: "Trip", action: { fields, steps: [{ do: "atk", hit: "%Skill+%Bonus", vs: "Fight" }] } },
] }] });
const fxOf = (names: string[]) => { const on = names.map(name => ({ name })); return [...sheetFx(on, book, [], [...HIT, ...DMG]), ...everyFx(on, book, HIT, DMG)]; };
const aim = (label: string, ...names: string[]) => {
  const e = liveSheet(sheet, fxOf(names)).sheet.sections[0]!.entries.find(x => x.label === label)!, a = stepAim(e.action!.steps[0]!, e.action);
  return [a.hit, a.dice];
};

describe("effects on every attack, on an action's", () => {
  it("add to its roll to hit and its damage, dice too, worked out or written", () => {
    expect(aim("Sword")).toEqual(["+8", "1d8+3"]);
    expect(aim("Sword", "Bless")).toEqual(["+9", "1d8+4"]);
    expect(aim("Bow", "Bless")).toEqual(["+5", "1d6+1"]);
    expect(aim("Written", "Bless")).toEqual(["+6", "2d6+1"]);
    expect(aim("Sword", "Smite")).toEqual(["+8", "1d8+3+1d8"]);                 // the fire is a part of its own
    expect(aim("Sword", "Luck die")).toEqual(["+8+1d4", "1d8+3"]);
  });
  it("count once when they're on its skill too, as they say for attacks", () => {
    expect(aim("Sword", "Grabbed")[0]).toBe("+6");
    expect(aim("Bow", "Grabbed")[0]).toBe("+2");
    expect(aim("Sword", "Grabbed", "Netted")[0]).toBe("+6");
    expect(aim("Sword", "Grabbed", "Blind")[0]).toBe("+1");
    expect(aim("Sword", "Grabbed", "Clumsy")[0]).toBe("+3");                    // one group: the biggest
    expect(aim("Sword", "Song")[0]).toBe("+6");
    expect(aim("Sword", "Rage")).toEqual(["+10", "1d8+5"]);
  });
  it("leave alone what isn't rolled to hit, or is opposed", () => {
    expect(aim("Fireball", "Bless")).toEqual([undefined, "6d6"]);
    expect(aim("Trip", "Bless")[0]).toBe("+8");
    expect(liveSheet(sheet, fxOf(["Bless"])).sheet.sections[0]!.entries.find(x => x.label === "Sword")!.action!.steps[1]!.dice).toBe("1d4");
  });
  it("aren't added again when options are taken", () => {
    const fx = fxOf(["Bless", "Grabbed"]), live = liveSheet(sheet, fx).sheet, e = live.sections[0]!.entries.find(x => x.label === "Sword")!;
    const a = withOptions(e.action!, [2], { rework: x => reworkAction(live, fx, e, x) }).action, s = stepAim(a.steps[0]!, a);
    expect(s.hit).toBe("+7");
    expect(s.dice).toMatch(/^1d8\+4\+(1d6\+1d6|2d6)$/);
  });
  it("an attack made by picking a skill: the same", () => {
    const as = (roll: string, ...names: string[]) => asAttack(roll, "Fight", names.map(name => ({ name })), book, HIT);
    expect([as("+8", "Bless"), as("+5", "Grabbed"), as("+9", "Rage")]).toEqual(["+9", "+5", "+9"]);
  });
});
