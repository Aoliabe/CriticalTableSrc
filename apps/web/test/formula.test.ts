// Formulas of a token's own values, and when a token faints or dies by them (System → Health).
import { describe, expect, it } from "vitest";
import { cleanMath, cleanSystem, downOf, downs, mathOf } from "@criticaltable/shared";

describe("formulas", () => {
  const values: Record<string, { v: number; m: number }> = { pv: { v: 7, m: 25 }, "temp hp": { v: 3, m: 3 } };
  const look = (name: string, max: boolean) => { const x = values[name.toLowerCase()]; return x ? (max ? x.m : x.v) : null; };

  it("reads numbers, signs, products and brackets", () => {
    expect(mathOf("0")).toBe(0);
    expect(mathOf("-5")).toBe(-5);
    expect(mathOf("2 + 3 * 4")).toBe(14);
    expect(mathOf("(2 + 3) * 4")).toBe(20);
    expect(mathOf("10 - -2")).toBe(12);
  });
  it("halves rounding down, and min / max", () => {
    expect(mathOf("25 / 2")).toBe(12);
    expect(mathOf("max(10, 25 / 2)")).toBe(12);
    expect(mathOf("MIN(3, 1, 2)")).toBe(1);
  });
  it("reads the token's values, now and most; one it hasn't counts 0", () => {
    expect(mathOf("%PV", look)).toBe(7);
    expect(mathOf("-max(10, %PV.max / 2)", look)).toBe(-12);
    expect(mathOf("%{Temp HP} + %{temp hp}.max", look)).toBe(6);
    expect(mathOf("%Mana + 1", look)).toBe(1);
  });
  it("refuses what isn't a formula", () => {
    for (const bad of ["", "2 +", "(1", "1)", "max 2", "alert(1)", "10HP", "1 / 0", "2 ** 3", "x".repeat(90)]) expect(mathOf(bad)).toBeNull();
  });
  it("keeps a formula tidy, and empty as never", () => {
    expect(cleanMath("  -max(10,   %PV.max / 2) ")).toBe("-max(10, %PV.max / 2)");
    expect(cleanMath("")).toBe("");
    expect(cleanMath(undefined)).toBe("");
    expect(cleanMath(3)).toBe("3");
    expect(cleanMath("2 +")).toBeNull();
  });
});

describe("fainting and dying by formulas", () => {
  const all = [{ id: 1, name: "PV" }];
  const system = cleanSystem({ targets: { soak: ["PV"], down: { pc: { faint: "0", dead: "-max(10, %PV.max / 2)" }, npc: { dead: "0" } } } });
  const at = (v: number, m = 25) => ({ res: { 1: { v, m } } });

  it("faints at 0 or under, dies at the formula or under (Tormenta20)", () => {
    expect(downOf(at(1), system.targets, "pc", all)).toBeNull();
    expect(downOf(at(0), system.targets, "pc", all)).toBe("faint");
    expect(downOf(at(-11), system.targets, "pc", all)).toBe("faint");
    expect(downOf(at(-12), system.targets, "pc", all)).toBe("dead");
    expect(downOf(at(-10, 8), system.targets, "pc", all)).toBe("dead");
  });
  it("each kind its own; an empty one never", () => {
    expect(downOf(at(0), system.targets, "npc", all)).toBe("dead");
    expect(downOf(at(-50), system.targets, "monster", all)).toBeNull();
    expect(downs(system.targets)).toBe(true);
    expect(downs(cleanSystem({}).targets)).toBe(false);
  });
  it("loads rules saved before formulas as the same rules", () => {
    const old = cleanSystem({ targets: { soak: ["PV"], down: { pc: { does: "faint", below: 1 }, npc: { does: "dead", below: -9 }, monster: { does: "none", below: 1 } } } });
    expect(old.targets.down).toEqual({ pc: { faint: "0", dead: "" }, npc: { faint: "", dead: "-10" }, monster: { faint: "", dead: "" } });
    expect(downOf(at(0), old.targets, "pc", all)).toBe("faint");
    expect(downOf(at(-9), old.targets, "npc", all)).toBeNull();
    expect(downOf(at(-10), old.targets, "npc", all)).toBe("dead");
  });
  it("drops a formula that isn't one", () => {
    expect(cleanSystem({ targets: { down: { pc: { faint: "2 +", dead: "-5" } } } }).targets.down.pc).toEqual({ faint: "", dead: "-5" });
  });
});
