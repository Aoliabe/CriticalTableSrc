import { describe, expect, it } from "vitest";
import type { Die, RollPart } from "@criticaltable/shared";
import { roll } from "../src/features/chat/dice";
import { natural20 } from "../src/features/chat/targets.service";
import { DEFAULT_SYSTEM } from "@criticaltable/shared";

type Dice = Extract<RollPart, { kind: "dice" }>;
const dice = (expr: string) => roll(expr).parts[0] as Dice;
const many = <T>(f: () => T, n = 200) => Array.from({ length: n }, f);
const live = (d: Dice) => d.rolls.filter((r: Die) => r.kept);

describe("dice", () => {
  it("as before: groups, numbers, keep and drop, a label", () => {
    const r = roll("4d6kh3+2 strength");
    expect(r.expression).toBe("4d6kh3+2");
    expect(r.label).toBe("strength");
    expect(live(r.parts[0] as Dice)).toHaveLength(3);
    expect(roll("d%").parts[0]).toMatchObject({ count: 1, sides: 100 });
    expect(roll("1d20 dodge").label).toBe("dodge");
  });

  it("explode: a die at its highest (or at the number given, or more) rolls one more", () => {
    for (const d of many(() => dice("3d6!"))) {
      const first = d.rolls.filter(r => !r.extra);
      expect(first).toHaveLength(3);
      expect(d.rolls.length - 3).toBe(d.rolls.filter(r => r.value === 6).length);
      expect(d.subtotal).toBe(d.rolls.reduce((s, r) => s + r.value, 0));
    }
    for (const d of many(() => dice("2d10!9"))) expect(d.rolls.length - 2).toBe(d.rolls.filter(r => r.value >= 9).length);
    expect(() => roll("1d6!1")).toThrow(/2 or more/);
  });

  it("reroll: a die showing that, or less, is rolled once more", () => {
    for (const d of many(() => dice("4d6r2"))) {
      const again = d.rolls.filter(r => r.rerolled);
      expect(again.every(r => !r.kept && r.value <= 2)).toBe(true);
      expect(live(d)).toHaveLength(4);
    }
    for (const d of many(() => dice("2d6r<3"))) expect(d.rolls.filter(r => r.rerolled).every(r => r.value < 3)).toBe(true);
    expect(() => roll("1d6r6")).toThrow(/Every face/);
  });

  it("fate dice: each −1, 0 or +1", () => {
    for (const d of many(() => dice("4dF"))) {
      expect(d.fate).toBe(true);
      expect(d.rolls.every(r => [-1, 0, 1].includes(r.value))).toBe(true);
      expect(d.subtotal).toBeGreaterThanOrEqual(-4);
    }
    expect(roll("4df+2 notice").label).toBe("notice");
    expect(() => roll("4dF!")).toThrow(/explode/);
  });

  it("modifiers go in any order, each once; rerolled ones are never kept", () => {
    for (const d of many(() => dice("5d6kh3r1"))) expect(live(d)).toHaveLength(3);
    expect(() => roll("2d6r1r2")).toThrow(/once/);
  });

  it("a pool: successes, less each failure", () => {
    for (const r of many(() => roll("6d10f1>=8"))) {
      const d = r.parts[0] as Dice, kept = live(d);
      expect(r.total).toBe(kept.filter(x => x.value >= 8).length - kept.filter(x => x.value <= 1).length);
      expect(r.goal?.passed).toBe(r.total > 0);
    }
    expect(() => roll("6d10f1")).toThrow(/pool/);
  });

  it("a pool that explodes counts the extra dice", () => {
    for (const r of many(() => roll("5d10!>=8"))) expect(r.total).toBe(live(r.parts[0] as Dice).filter(x => x.value >= 8).length);
  });

  it("there's a limit to how many dice explode", () => {
    expect(() => roll("100d3!2")).toThrow(/more than 200/);
  });

  it("max, min and avg: each die at its highest, lowest or middle", () => {
    expect(roll("max(2d8+2)")).toMatchObject({ total: 18, expression: "max(2d8+2)", fixed: "max" });
    expect(roll("min(2d8+2)").total).toBe(4);
    expect(roll("avg(2d8+2)").total).toBe(11);
    expect(roll("avg(1d6+1)").total).toBe(4);                     // 4.5 rounds down
    expect(roll("MAX( 2d6 - 1 ) fire")).toMatchObject({ total: 11, expression: "max(2d6-1)", label: "fire" });
    expect(roll("max(1d20+5)>=25")).toMatchObject({ total: 25, expression: "max(1d20+5)>=25", goal: { passed: true } });
    expect(roll("max(3d6!r1)").total).toBe(18);                   // never explodes nor rolls again
    expect(roll("max(4d6kh3)").total).toBe(18);
    expect(roll("max(8)", true).total).toBe(8);
    expect(roll("1d6").fixed).toBeUndefined();
    expect(() => roll("max(2d8 fire)")).toThrow(/inside max/);
  });
});

describe("math", () => {
  it("+ - * / ^ and brackets, without dice", () => {
    const r = roll("4*(1500-(2500/50))+(50)^2 budget");
    expect(r.total).toBe(8300);
    expect(r.expression).toBe("4*(1500-(2500/50))+(50)^2");
    expect(r.label).toBe("budget");
    expect(roll("2^3^2").total).toBe(512);
    expect(roll("-2^2").total).toBe(-4);
    expect(roll("7/2").total).toBe(3);
    expect(() => roll("1/(2-2)")).toThrow(/zero/);
    expect(() => roll("(1+2")).toThrow(/bracket/);
  });
  it("dice inside the math, and a goal", () => {
    for (const r of many(() => roll("(2d6+3)*2 >= 10 hit"))) {
      expect(r.math).toBe(true);
      expect(r.total).toBe(((r.parts[0] as Dice).subtotal + 3) * 2);
      expect(r.goal?.passed).toBe(r.total >= 10);
      expect(r.label).toBe("hit");
    }
  });
  it("plain rolls and bracketed labels stay as before", () => {
    expect(roll("1d20+5 attack (stealth)").math).toBeUndefined();
    expect(roll("1d20 (stealth)").label).toBe("(stealth)");
  });
});


describe("natural rolls against a defense", () => {
  const sys = (c: object) => ({ rolls: DEFAULT_SYSTEM.rolls, criticals: { ...DEFAULT_SYSTEM.criticals, ...c } });
  it("a natural 20 hits only when the system says so; a 1 misses when it says so", () => {
    expect(natural20("miss", 20, sys({}))).toBe("miss");
    expect(natural20("miss", 20, sys({ hitOnBest: true }))).toBe("hit");
    expect(natural20("miss", 19, sys({ hitOnBest: true }))).toBe("miss");
    expect(natural20("crit", 1, sys({ missOn1: true }))).toBe("miss");
    expect(natural20("hit", null, sys({ missOn1: true, hitOnBest: true }))).toBe("hit");
  });
});
