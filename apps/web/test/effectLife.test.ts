// An effect's life: what it brings along, what it turns into when put on again, its roll each turn, its miss chances.
import { describe, expect, it } from "vitest";
import { cleanEffectOptions, missOf, putWith, takeOff, withValues, TURN_DICE, type Effect, type EffectBookEntry } from "@criticaltable/shared";

const book: (EffectBookEntry & { miss?: { by?: number; at?: number } })[] = [
  { name: "Stunned", includes: ["Flat-footed"] },
  { name: "Flat-footed" },
  { name: "Unconscious", includes: ["Helpless", "Prone"] },
  { name: "Helpless", includes: ["Flat-footed", "Unconscious"] },
  { name: "Prone" },
  { name: "Shaken", repeat: "Frightened" },
  { name: "Frightened" },
  { name: "Blinded", miss: { by: 50 } },
  { name: "Concealed", miss: { at: 20 } },
];
const find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase());
let n = 0;
const id = () => `id${++n}`;
const fx = (name: string, more: Partial<Effect> = {}): Effect => ({ id: id(), name, turns: 2, by: "gm", ...more });
const names = (es: Effect[]) => es.map(e => e.name);

describe("effect options", () => {
  it("keeps includes, repeat, a roll each turn and miss chances", () => {
    expect(cleanEffectOptions({ includes: ["Prone", " prone ", "", "Helpless"], repeat: "Frightened", turnRoll: { dice: "1d20 + %Fort", ends: "15" }, miss: { by: 50, at: 0 } }))
      .toEqual({ includes: ["Prone", "Helpless"], repeat: "Frightened", turnRoll: { dice: "1d20+%Fort", ends: 15 }, miss: { by: 50 } });
  });
  it("drops what isn't dice or is out of range", () => {
    expect(cleanEffectOptions({ turnRoll: { dice: "rm -rf" }, miss: { by: 250, at: -5 } })).toEqual({ miss: { by: 100 } });
    expect(cleanEffectOptions({ turnRoll: { dice: "1d6" } })).toEqual({ turnRoll: { dice: "1d6" } });
    expect(TURN_DICE.test("2d6+%{Temp HP}.max-1")).toBe(true);
    expect(TURN_DICE.test("1d20+")).toBe(false);
  });
});

describe("putting effects on", () => {
  it("brings what an effect includes, tied to it, and takes it off with it", () => {
    const b = putWith({ res: {}, effects: [] }, fx("Stunned"), find, [], id);
    expect(names(b.effects)).toEqual(["Stunned", "Flat-footed"]);
    expect(b.effects[1]).toMatchObject({ from: b.effects[0]!.id, turns: null });
    expect(takeOff(b, e => e.name === "Stunned", []).effects).toEqual([]);
  });
  it("brings what those include too, once, and not what the token has", () => {
    const own = fx("Prone");
    const b = putWith({ res: {}, effects: [own] }, fx("Unconscious"), find, [], id);
    expect(names(b.effects)).toEqual(["Prone", "Unconscious", "Helpless", "Flat-footed"]);
    const off = takeOff(b, e => e.name === "Unconscious", []);
    expect(off.effects).toEqual([own]);                       // its own Prone stays
  });
  it("turns into its repeat when the token has it already", () => {
    const once = putWith({ res: {}, effects: [] }, fx("Shaken"), find, [], id);
    expect(names(once.effects)).toEqual(["Shaken"]);
    const twice = putWith(once, fx("Shaken"), find, [], id);
    expect(names(twice.effects)).toEqual(["Frightened"]);
    expect(twice.put[0]!.name).toBe("Frightened");
  });
  it("stops at the most effects a token may have", () => {
    expect(putWith({ res: {}, effects: [] }, fx("Unconscious"), find, [], id, undefined, 2).effects).toHaveLength(2);
  });
});

describe("miss chance and each turn's roll", () => {
  it("counts the biggest of each way", () => {
    expect(missOf([fx("Blinded"), fx("Concealed")], book, "by")).toBe(50);
    expect(missOf([fx("Blinded"), fx("Concealed")], book, "at")).toBe(20);
    expect(missOf(undefined, book, "at")).toBe(0);
  });
  it("writes the bearer's values into the dice", () => {
    const look = (name: string, max: boolean) => (name === "Fort" ? 5 : name === "Temp HP" ? (max ? 10 : -2) : null);
    expect(withValues("1d20+%Fort", look)).toBe("1d20+5");
    expect(withValues("1d6+%{Temp HP}-%{Temp HP}.max", look)).toBe("1d6-2-10");
    expect(withValues("1d20+%Nope", look)).toBe("1d20+0");
  });
});
