// A roll in the chat, written again as the line that makes it.
import { describe, expect, it } from "vitest";
import { aimedRoll, type Roll, type Targeted } from "@criticaltable/shared";
import { lineOfRoll } from "../src/shared/rollLine";

const roll = (expression: string, label = "", targeted?: Partial<Targeted>): Roll =>
  ({ expression, label, parts: [], total: 1, ...(targeted ? { targeted: { way: "hurt", amount: 1, hits: [], applied: true, map: "m", ...targeted } as Targeted } : {}) });
const hit = (expression: string, base?: string) => ({ attack: { expression, total: 1, ...(base ? { base } : {}) } });

describe("a roll as a macro's line", () => {
  it("is the same dice and name", () => {
    expect(lineOfRoll(roll("1d20+5", "Luta"))).toEqual({ name: "Luta", line: "/r 1d20+5 Luta" });
    expect(lineOfRoll(roll("6d10>=8"))).toEqual({ name: "6d10>=8", line: "/r 6d10>=8" });
    expect(lineOfRoll(roll("1d20+5", "Sword (critical!)"), [], true)).toEqual({ name: "Sword", line: "/gm 1d20+5 Sword" });
    expect(lineOfRoll(roll("1d6", "x".repeat(90)))!.name).toHaveLength(40);
  });
  it("on targets, opens the same pop-up", () => {
    expect(lineOfRoll(roll("2d8+3", "Cure", { way: "heal" }))!.line).toBe("/r heal 2d8+3 Cure");
    expect(aimedRoll(lineOfRoll(roll("2d6kh1+4", "Bite", {}))!.line)).toMatchObject({ way: "hurt", dice: "2d6kh1+4", label: "Bite" });
    const both = lineOfRoll(roll("1d8+4", "Bite [x]", { ...hit("2d20kh1+7", "1d20+7"), more: [{ expression: "1d6", total: 3 }] }))!;
    expect(both.line).toBe("/r atk [1d20+7 Bite x] [1d8+4] [1d6]");
    expect(aimedRoll(both.line)).toMatchObject({ hit: "1d20+7", dice: "1d8+4", label: "Bite x [1d6]" });
  });
  it("names the sheet's attack", () => {
    const attacks = ["Sword", "Sword of Fire", "Bow (long)"], of = (label: string, roller?: string) => lineOfRoll(roll("1d8", label, { ...hit("1d20"), roller }), attacks);
    expect(of("Aenan: Sword of Fire", "t")).toEqual({ name: "Sword of Fire", line: "/r attack:@me:Sword of Fire" });
    expect(of("Aenan: Bow (long) · Flaming (critical!)", "t")!.line).toBe("/r attack:@me:Bow (long)");
    expect(of("Aenan: Sword [Magic weapon]", "t")!.line).toBe("/r attack:@me:Sword");
    expect(of("sword")!.line).toBe("/r attack:@me:Sword");
    expect(of("Aenan: Swordfish · Reach", "t")).toEqual({ name: "Swordfish", line: "/r atk [1d20 Swordfish] [1d8]" });
  });
  it("only effects, or nothing to roll again", () => {
    expect(lineOfRoll(roll("", "", { noDamage: true, effects: [{ name: "Net" }] as Targeted["effects"] }))).toEqual({ name: "Net", line: "/r effect Net" });
    expect(lineOfRoll(roll("", "Trip", { noDamage: true, ...hit("1d20+2") }))!.line).toBe("/r 1d20+2 Trip");
    expect(lineOfRoll(roll("", "Save", { noDamage: true }))).toBeNull();
    expect(lineOfRoll(roll("1d6", "", { act: { token: "a", id: "b", name: "c" } }))).toBeNull();
  });
});
