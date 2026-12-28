import { cleanActionRules } from "@criticaltable/shared";
import { describe, expect, it } from "vitest";
import { withOptions } from "../src/shared/sheet/action";
import { steppedDice } from "../src/shared/sheet/dieSteps";
import { cleanSheet, liveSheet, reworkAction } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { writtenSheet } from "../src/shared/sheet/writtenSheet";

const cols = ["-1", "+1", "+2"], row = (name: string, ...c: string[]) => ({ name, cells: Object.fromEntries(cols.map((k, i) => [k, c[i]])) });
const kinds = (list?: string) => [
  { name: "Mod", fields: [], costs: [] },
  { name: "Attack", mods: [{ kind: "Mod" }], costs: [], steps: [{ do: "atk", hit: "2", dice: "%{Damage}" }], fields: [{ name: "Damage", type: "formula", ...(list ? { list } : {}) }] },
];
const step = (label: string, Damage: string) => ({ label, action: { kind: "Mod" }, passive: { fields: { Damage } } });
const make = (list?: string) => cleanActionRules({
  lists: [{ name: "Steps", columns: cols.map(name => ({ name, kind: "text" })), options: [row("1d6", "1d4", "1d8", "1d10"), row("1d8", "1d6", "1d10", "1d12"), row("1d12", "1d10", "3d6", "4d6"), row("2d6", "1d10", "3d6", "4d6")] },
    { name: "Ladder", options: [{ name: "1d4" }, { name: "1d6" }, { name: "1d8" }] }],
  kinds: kinds(list), library: [step("Adamant", "+1"), step("Large", "+1"), step("Small", "-1"), step("Fiery", "+1d6"), step("Other", "=2d6")],
});
const rules = make("Steps"), list = rules.lists[0]!;
const played = (Damage: string | undefined, mods: string[], r = rules, options?: unknown[]) => {
  const s = cleanSheet({ format: "criticaltable-sheet", version: 1, name: "X", sections: [{ title: "Attacks", kind: "Attack", entries: [
    { label: "Sword", action: { kind: "Attack", fields: Damage === undefined ? {} : { Damage }, ...(options ? { options } : {}) }, mods }] }] }, r);
  const base = withEdits(s, {}, r), live = liveSheet(base, []).sheet;
  return { base, live, e: live.sections[0]!.entries[0]! };
};
const dice = (e: ReturnType<typeof played>["e"]) => e.action?.steps[0]?.dice;

describe("dice steps", () => {
  it("moves the first die, going on past the last column", () => {
    expect(steppedDice("1d8", 1, list)).toBe("1d10");
    expect(steppedDice("d8", -1, list)).toBe("1d6");
    expect(steppedDice("1d8+1d6", 2, list)).toBe("1d12+1d6");
    expect(steppedDice("1d8", 3, list)).toBe("3d6");
    expect(steppedDice("1d12", 9, list)).toBe("4d6");
    expect(steppedDice("4d4", 1, list)).toBe("4d4");
    expect(steppedDice("1d6", 9, rules.lists[1]!)).toBe("1d8");
  });
  it("adds the mods' steps up, before the other changes' order matters", () => {
    expect(dice(played("1d8", ["Adamant"]).e)).toBe("1d10");
    expect(dice(played("1d8", ["Adamant", "Large"]).e)).toBe("1d12");
    expect(dice(played("1d8", ["Adamant", "Small"]).e)).toBe("1d8");
    expect(dice(played("1d8", ["Adamant", "Fiery"]).e)).toBe("1d10+1d6");
    expect(dice(played("1d8", ["Adamant", "Other"]).e)).toBe("3d6");
    expect(played(undefined, ["Adamant"]).e.action?.fields?.Damage).toBeUndefined();
  });
  it("an option's steps join the mods', from the weapon's own die", () => {
    const { live, e } = played("1d8", ["Adamant"], rules, [{ name: "Heavy", max: 3, fields: { Damage: "+1" } }, { name: "Fire", max: 1, fields: { Damage: "+1d6" } }]);
    const cast = (times: number[]) => withOptions(e.action!, times, { rules, rework: a => reworkAction(live, [], e, a) }).action.steps[0]!.dice;
    expect(cast([1, 0])).toBe("1d12");
    expect(cast([1, 1])).toBe("1d12+1d6");
    expect(cast([2, 0])).toBe("3d6");
    expect(cast([0, 0])).toBe("1d10");
  });
  it("a field with no list still adds; the file keeps what's written", () => {
    expect(dice(played("1d8", ["Adamant"], make()).e)).toBe("1d8+1");
    const file = JSON.stringify(writtenSheet(played("1d8", ["Adamant"]).base));
    expect(file).toContain("1d8");
    expect(file).not.toMatch(/ladders|moved|1d10/);
  });
});
