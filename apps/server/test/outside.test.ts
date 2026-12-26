// Dice other programs ask for (Beyond20): rolled here, with the table's criticals.
import { describe, expect, it } from "vitest";
import { OUTSIDE_ROLLS } from "@criticaltable/shared";
import { member, pause, table, useServer, user, type Person } from "./support/server";

useServer();

describe("rolls from other programs", () => {
  async function seats() {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
    for (const p of [gm, ann]) await p.enter(t);
    const said = gm.listen("chat:message"), seen = ann.listen("chat:message");
    const heard = async (): Promise<any[]> => { await pause(800); seen.splice(0); return said.splice(0).filter(m => m.result).map(m => m.result); };
    const rules = async (c: object) => expect(await gm.ack("settings:set", { system: { criticals: { effect: "dice", times: 2, missOn1: true, ...c } } })).toEqual({ ok: true });
    const outside = (p: Person, rolls: unknown, more: object = {}) => p.ack("chat:outside", { name: "Aenan", title: "Longsword", rolls, ...more });
    /** Rolled until the d20 shows a critical (`threat` 2) or a natural 1. */
    const until = async (critical: boolean, rolls: object[]) => {
      for (let i = 0; i < 200; i++) {
        expect(await outside(ann, rolls)).toEqual({ ok: true });
        const all = await heard();
        if ((all[0].parts[0].rolls[0].value > 1) === critical) return all.map(r => [r.expression, r.label]);
      }
      throw new Error("never came");
    };
    return { gm, ann, seen, heard, rules, outside, until };
  }
  const hit = { kind: "hit", dice: "1d20+5", threat: 2 }, hurt = { kind: "damage", dice: "1d8+3", label: "Slashing" };

  it("are rolled together, and a critical reaches their damage", async () => {
    const { rules, until } = await seats();
    await rules({});
    expect(await until(true, [hit, hurt, { ...hurt, dice: "7", label: "" }])).toEqual([["1d20+5", "Aenan: Longsword (critical!)"], ["2d8+3", "Aenan: Longsword · Slashing (critical ×2)"], ["7", "Aenan: Longsword (critical ×2)"]]);
    // its own critical dice, in place of the table's
    const own = { kind: "critical", dice: "1d8", label: "Slashing" };
    expect(await until(true, [hit, hurt, own])).toEqual([["1d20+5", "Aenan: Longsword (critical!)"], ["1d8+3", "Aenan: Longsword · Slashing"], ["1d8", "Aenan: Longsword · Slashing (critical)"]]);
  }, 60_000);

  it("leave the critical dice out when there's none", async () => {
    const { ann, heard, outside, rules } = await seats();
    await rules({});
    let plain = 0;
    while (!plain) {
      await outside(ann, [{ ...hit, threat: 20 }, hurt, { kind: "critical", dice: "1d8" }]);
      const all = await heard();
      if (all[0].parts[0].rolls[0].value < 20) { expect(all).toHaveLength(2); plain++; }
    }
  }, 60_000);

  it("are only dice, few, and in secret only for those who run the table", async () => {
    const { gm, ann, seen, outside } = await seats();
    expect((await outside(ann, [])).ok).toBe(false);
    expect((await outside(ann, [{ total: 30 }])).ok).toBe(false);                     // the server says no number it didn't roll
    expect((await outside(ann, [{ dice: "1d20 hello" }])).ok).toBe(false);
    expect((await outside(ann, Array.from({ length: OUTSIDE_ROLLS + 1 }, () => hurt))).ok).toBe(false);
    expect((await outside(ann, [hurt], { secret: true })).ok).toBe(false);
    await pause(500); seen.splice(0);
    expect(await outside(gm, [hurt], { secret: true })).toEqual({ ok: true });
    await pause(500);
    expect(seen).toEqual([]);
    expect(await outside(gm, [hurt])).toEqual({ ok: true });
    await pause(500);
    expect(seen).toHaveLength(1);
  }, 60_000);
});
