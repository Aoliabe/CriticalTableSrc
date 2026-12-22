// How far a saving throw passed or failed (System -> Rolls "Degrees of a save"): three systems' cases.
import { describe, expect, it } from "vitest";
import { Person, member, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const EFFECTS = ["Poisoned", "Unconscious", "Shaken", "Frightened", "Fleeing"].map(name => ({ name, mods: [], duration: "4" }));
// D&D 5e: only some poisons, by 5; Tormenta20: passing by 10 too; Pathfinder 2e: four degrees, by 10
const FIVE = [{ name: "Badly failed", made: false, by: 5 }];
const TEN = [{ name: "Critical success", made: true, by: 10, damage: "none", effects: "none" }, { name: "Critical failure", made: false, by: 10, damage: "double" }];

async function party(degrees: object[], rolls: object = {}) {
  const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
  for (const p of [gm, ann] as Person[]) await p.enter(t);
  const hp = ((await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[]).find(r => r.name === "HP").id as number;
  expect(await gm.ack("settings:set", { system: { rolls, targets: { saveBy: "targets", degrees } }, effects: { put: EFFECTS } })).toEqual({ ok: true });
  expect(await gm.ack("token:add", { asset: image, name: "Orc" })).toEqual({ ok: true });
  const orcs = async () => (await gm.ask("token:list", { session_id: t }, "token:all")).tokens as any[], orc = (await orcs())[0].id as string;
  expect(await gm.ack("token:update", { id: orc, patch: { res: { [hp]: { v: 100, m: 100 } } } })).toEqual({ ok: true });
  /** 20 damage, a save against DC 15, answered with `dice`: what the orc has left, and its effects. */
  const cast = async (dice: string, save: object = {}, effects: object[] = []) => {
    expect(await gm.ack("token:update", { id: orc, patch: { res: { [hp]: { v: 100, m: 100 } } } })).toEqual({ ok: true });
    for (const e of (await orcs())[0].effects ?? []) expect(await gm.ack("effect:remove", { id: orc, effect: e.id })).toEqual({ ok: true });
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "20", targets: [orc], resources: [hp], effects, save: { name: "Fortitude", dc: 15, ...save } })).toEqual({ ok: true });
    const id = (await said as any).id as number;
    expect(await gm.ack("chat:save", { id, token: orc, dice: /^\d+$/.test(dice) ? (dice === "1" ? "min(1d2)" : `max(1d2+${Number(dice) - 2})`) : dice })).toEqual({ ok: true });
    const now = (await orcs())[0], m = ((await gm.ask("chat:history", { session_id: t }, "chat:history")).messages as any[]).find(x => x.id === id);
    return { hp: now.res[hp].v as number, effects: (now.effects ?? []).map((e: any) => e.name) as string[], degree: m.result.targeted.hits[0].degree?.name as string | undefined, id };
  };
  const left = async () => { const o = (await orcs())[0]; return { hp: o.res[hp].v as number, effects: (o.effects ?? []).map((e: any) => e.name) as string[] }; };
  return { gm, orc, cast, left };
}

describe("degrees of a saving throw", () => {
  it("none said: it passes or fails, as ever", async () => {
    const { cast } = await party([]);
    expect(await cast("1")).toMatchObject({ hp: 80, degree: undefined });
    expect(await cast("30")).toMatchObject({ hp: 90, degree: undefined });
  });
  it("a poison that knocks out who fails by 5", async () => {
    const { cast } = await party(FIVE), sleep = [{ name: "Poisoned", turns: "4", save: "Fortitude", onDegree: [{ degree: "badly failed", name: "Unconscious" }] }];
    expect(await cast("11", {}, sleep)).toMatchObject({ effects: ["Poisoned"], degree: undefined });
    expect(await cast("10", {}, sleep)).toMatchObject({ effects: ["Unconscious"], degree: "Badly failed", hp: 80 });
    expect(await cast("15", {}, sleep)).toMatchObject({ effects: [], hp: 90 });
  });
  it("four degrees: a basic save, and an effect for each", async () => {
    const { cast } = await party(TEN), fear = [{ name: "Frightened", turns: "4", save: "Will", onSave: "Shaken", onDegree: [{ degree: "Critical failure", name: "Fleeing" }] }];
    expect(await cast("25", {}, fear)).toMatchObject({ hp: 100, effects: [], degree: "Critical success" });
    expect(await cast("24", {}, fear)).toMatchObject({ hp: 90, effects: ["Shaken"], degree: undefined });
    expect(await cast("6", {}, fear)).toMatchObject({ hp: 80, effects: ["Frightened"], degree: undefined });
  });
  it("failing by much: double damage and its own effect; undone, put back, and marked by hand", async () => {
    const { cast, gm, orc, left } = await party(TEN), fear = [{ name: "Frightened", turns: "4", save: "Will", onSave: "Shaken", onDegree: [{ degree: "Critical failure", name: "Fleeing" }] }];
    const worst = await cast("5", {}, fear);
    expect(worst).toMatchObject({ hp: 60, effects: ["Fleeing"], degree: "Critical failure" });
    // undone, put back, and marked by hand as saved: a plain save
    expect(await gm.ack("chat:apply", { id: worst.id, on: false })).toEqual({ ok: true });
    expect(await left()).toEqual({ hp: 100, effects: [] });
    expect(await gm.ack("chat:apply", { id: worst.id, on: true })).toEqual({ ok: true });
    expect(await left()).toEqual({ hp: 60, effects: ["Fleeing"] });
    expect(await gm.ack("chat:saved", { id: worst.id, token: orc, saved: true })).toEqual({ ok: true });
    expect(await left()).toEqual({ hp: 90, effects: ["Shaken"] });
  });
  it("a save the action says negates still does, passed by much or not", async () => {
    const { cast } = await party([{ name: "Well passed", made: true, by: 5, damage: "half" }]);
    expect(await cast("30", { onSuccess: "none" })).toMatchObject({ hp: 100, degree: "Well passed" });
  });
  it("in a dice pool, by how many successes", async () => {
    const { cast } = await party([{ name: "Botch", made: false, by: 2, damage: "double" }], { way: "pool", die: 10, success: 8 });
    expect(await cast("3d10>=1", { dc: 4 })).toMatchObject({ hp: 80, degree: undefined });
    expect(await cast("2d10>=1", { dc: 4 })).toMatchObject({ hp: 60, degree: "Botch" });
  });
});
