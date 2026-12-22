// The degrees of a saving throw (System -> Rolls), and which effects of an area work where a token stands.
import { describe, expect, it } from "vitest";
import { awaits, cleanDegrees, degreeOf, effectsLeft, saveMargin, saveShare, working, type SaveDegree } from "@criticaltable/shared";
import { cleanAction } from "../src/shared/sheet/action";

const crit: SaveDegree = { name: "Critical success", made: true, by: 10, damage: "none", effects: "none" };
const fumble: SaveDegree = { name: "Critical failure", made: false, by: 10, damage: "double" };
const worse: SaveDegree = { name: "Fails by 5", made: false, by: 5 };

describe("degrees of a save", () => {
  it("keeps a name each, once, with the numbers in their limits", () => {
    expect(cleanDegrees([{ name: " Far  off ", by: 200, made: "yes", damage: "triple" }, { name: "far off" }, { name: "" }, crit])).toEqual([{ name: "Far off", made: false, by: 99 }, crit]);
    expect(cleanDegrees("no")).toEqual([]);
  });
  it("takes the farthest one the margin reaches, on its own side", () => {
    const all = [worse, crit, fumble];
    expect(degreeOf(all, false, -4)).toBeUndefined();
    expect(degreeOf(all, false, -7)).toBe(worse);
    expect(degreeOf(all, false, -12)).toBe(fumble);
    expect(degreeOf(all, true, 12)).toBe(crit);
  });
  it("tells the margin in each way of rolling", () => {
    expect(saveMargin({ total: 12 }, 15)).toBe(-3);
    expect(saveMargin({ total: 40, goal: { op: "<=", value: 55, passed: true } }, 0)).toBe(15);
    expect(saveMargin({ total: 3, goal: { op: ">=", value: 6, each: true, passed: true } }, 1)).toBe(2);
  });
  it("shares the damage: passed never more than the roll leaves", () => {
    expect(saveShare({ saved: true, degree: crit }, 0.5)).toBe(0);
    expect(saveShare({ saved: true }, 0.5)).toBe(0.5);
    expect(saveShare({ saved: false, degree: fumble }, 0.5)).toBe(2);
    expect(saveShare({ saved: false }, 0.5)).toBe(1);
  });
  it("puts the degree's own effect in place of the action's", () => {
    const effects = [{ name: "Poisoned", turns: 3, onDegree: [{ degree: "fails by 5", name: "Asleep", turns: 2 }] }];
    expect(effectsLeft(effects, { saved: false, degree: worse }, undefined, "none").map(e => e.name)).toEqual(["Asleep"]);
    expect(effectsLeft(effects, { saved: false }, undefined, "none").map(e => e.name)).toEqual(["Poisoned"]);
    expect(effectsLeft(effects, { saved: true, degree: crit }, "all", "all")).toEqual([]);
  });
  it("an action names the effect of a degree", () => {
    expect(cleanAction({ steps: [{ do: "effect", label: "Poisoned" }], degrees: [{ degree: "Fails by 5", effect: "Asleep" }, { degree: "x" }] })?.degrees).toEqual([{ degree: "Fails by 5", effect: "Asleep" }]);
  });
});

describe("areas", () => {
  it("an effect that works only inside rests while its bearer is out", () => {
    const fx = [{ name: "Aura", within: "a" }, { name: "Blessed" }];
    expect(working(fx, "t1", [{ id: "a", inside: ["t1"] }]).map(e => e.name)).toEqual(["Aura", "Blessed"]);
    expect(working(fx, "t2", [{ id: "a", inside: ["t1"] }]).map(e => e.name)).toEqual(["Blessed"]);
    expect(working(fx, "t2", []).map(e => e.name)).toEqual(["Aura", "Blessed"]);      // an area this person isn't told of
  });
  it("waits for those picked, or for anyone but those it reached", () => {
    expect(awaits({ msg: 1, wait: ["a"], res: [] }, "b")).toBe(false);
    expect(awaits({ msg: 1, wait: [], res: [], but: ["a"] }, "b")).toBe(true);
    expect(awaits({ msg: 1, wait: [], res: [], but: ["a"] }, "a")).toBe(false);
  });
});
