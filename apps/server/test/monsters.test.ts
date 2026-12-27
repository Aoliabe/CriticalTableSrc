// What players get of a monster's HP and notes.
import { describe, expect, it } from "vitest";
import { conditionOf, hpViewOf, isMonster, playersToken, type Token } from "@criticaltable/shared";
import { Person, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const set = (p: Person, monsterHp: string) => p.ack("settings:set", { monsterHp });
const update = (p: Person, id: string, patch: object) => p.ack("token:update", { id, patch });
async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const [master, ann, watcher] = [await member(gm, t, "master"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  for (const p of [gm, master, ann, watcher]) await p.enter(t);
  const [hp] = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[];
  const put = async (p: Person, name: string, extra: object = {}) => {
    expect(await p.ack("token:add", { asset: image, name, ...extra })).toEqual({ ok: true });
    return (await tokens(gm, t)).find(x => x.name === name) as any;
  };
  return { t, gm, master, ann, watcher, hp: hp.id as number, put };
}

describe("what a token is, and who controls it", () => {
  const seen = async (p: Person, t: string, id: string) => (await tokens(p, t)).find(x => x.id === id);

  it("is chosen by those who run the table: a monster or an NPC may have a sheet, a character needs none", async () => {
    const { t, gm, ann, hp, put } = await party();
    const { character } = (await gm.http("POST", "/api/characters", { name: "Zed" })).body;
    const res = { [hp]: { v: 5, m: 10 } };
    const [zed, npc, pc] = [await put(gm, "Zed", { kind: "monster", character: character.id, res }), await put(gm, "Keeper", { kind: "npc", res, notes: "a spy" }), await put(gm, "Hero", { kind: "pc", res })];
    for (const x of [zed, npc]) expect(await seen(ann, t, x.id)).toMatchObject({ res: {}, notes: "", blur: { condition: "Wounded" } });
    expect(await seen(ann, t, pc.id)).toMatchObject({ kind: "pc", res });
    // a player's is a character, whatever they ask
    const mine = await put(ann, "Mine", { kind: "monster", owner: `u:${gm.id}` });
    expect(mine).toMatchObject({ owner: `u:${ann.id}` });
    expect(mine.kind).toBe("pc");
    await update(ann, mine.id, { kind: "npc", owner: `u:${gm.id}` });         // not theirs to say
    expect(await seen(gm, t, mine.id)).toEqual(mine);
    expect(await update(gm, npc.id, { kind: "everything" })).toEqual({ ok: true });
    expect(await seen(gm, t, npc.id)).toMatchObject({ kind: "npc" });
  });

  it("given to a player, it's theirs: whole, seen, moved, with its sheet; and it can be taken back", async () => {
    const { t, gm, ann, watcher, hp, put } = await party(), bob = await member(gm, t, "player");
    await bob.enter(t);
    const { character } = (await gm.http("POST", "/api/characters", { name: "Aria" })).body, sheet = (p: Person) => p.http("GET", `/api/session-character/${t}/${character.id}`);
    const res = { [hp]: { v: 5, m: 10 } };
    const aria = await put(gm, "Aria", { kind: "pc", owner: `u:${ann.id}`, character: character.id, hidden: true, res, notes: "x" });
    expect(await seen(ann, t, aria.id)).toMatchObject({ owner: `u:${ann.id}`, kind: "pc", res, notes: "x" });
    expect((await seen(ann, t, aria.id)).hidden).toBeUndefined();             // a player's can't be
    expect(await update(ann, aria.id, { x: 70 })).toEqual({ ok: true });
    expect((await update(bob, aria.id, { x: 70 })).ok).toBe(false);
    expect((await sheet(ann)).body.character).toMatchObject({ mine: false, controls: true });
    expect((await sheet(bob)).status).toBe(403);

    // an NPC given to bob, at once
    const npc = await put(gm, "Guide", { kind: "npc", hidden: true, res });
    expect(await seen(bob, t, npc.id)).toBeUndefined();
    const arrives = bob.next("token:added"), told = gm.next("token:updated");
    expect(await update(gm, npc.id, { owner: `u:${bob.id}` })).toEqual({ ok: true });
    expect(await arrives).toMatchObject({ id: npc.id, owner: `u:${bob.id}`, res });
    expect(await told).toMatchObject({ id: npc.id, patch: { owner: `u:${bob.id}`, kind: "pc", hidden: false } });
    expect(await update(bob, npc.id, { x: 140 })).toEqual({ ok: true });
    // back to a monster: the master's again
    expect(await update(gm, npc.id, { kind: "monster" })).toEqual({ ok: true });
    expect(await seen(gm, t, npc.id)).toMatchObject({ owner: `u:${gm.id}`, kind: "monster" });
    expect(await seen(bob, t, npc.id)).toMatchObject({ res: {}, blur: {} });
    expect((await update(bob, npc.id, { x: 70 })).ok).toBe(false);
    for (const bad of [`u:${watcher.id}`, "u:999999", "", null, {}]) expect((await update(gm, npc.id, { owner: bad })).ok, String(bad)).toBe(false);
  });
});

describe("a monster's HP", () => {
  it("is a word for players, and exact for those who run the table; its notes are only theirs", async () => {
    const { t, gm, master, ann, watcher, hp, put } = await party();
    const heard = [ann, watcher].map(p => { const all: any[] = []; p.socket.onAny((e, d) => all.push([e, d])); return all; });
    const orc = await put(gm, "Orc", { res: { [hp]: { v: 37, m: 43 } }, notes: "weak to fire" });
    await update(gm, orc.id, { res: { [hp]: { v: 13, m: 43 } } });
    await update(gm, orc.id, { notes: "weak to frost" });
    await gm.ack("fight:roll", { id: orc.id, roll: "+9" });
    await pause(150);
    for (const p of [ann, watcher]) {
      const [seen] = await tokens(p, t);
      expect(seen).toMatchObject({ name: "Orc", res: {}, notes: "", blur: { as: "words", condition: "Badly wounded" } });
      expect(seen).not.toHaveProperty("initRoll");
    }
    for (const all of heard) expect(JSON.stringify(all)).not.toMatch(/weak to|"v":(37|13)|"m":43|initRoll/);
    for (const p of [gm, master]) {
      const [whole] = await tokens(p, t);
      expect(whole).toMatchObject({ res: { [hp]: { v: 13, m: 43 } }, notes: "weak to frost", initRoll: "1d20+9" });
      expect(whole).not.toHaveProperty("blur");
    }
  });

  it("is shown as the table chooses, at once", async () => {
    const { t, gm, master, ann, hp, put } = await party();
    const orc = await put(gm, "Orc", { res: { [hp]: { v: 13, m: 43 } }, notes: "x" });
    for (const [view, seen] of [
      ["bars", { res: { [hp]: { v: 40, m: 100 } }, blur: { as: "bars" } }], ["nothing", { res: {}, blur: { as: "nothing" } }],
      ["numbers", { res: { [hp]: { v: 13, m: 43 } }, notes: "" }], ["words", { res: {}, blur: { as: "words", condition: "Badly wounded" } }]] as const) {
      const arrives = ann.next("token:all");
      expect(await set(master, view)).toEqual({ ok: true });
      expect((await arrives).tokens[0]).toMatchObject(seen);
    }
    for (const bad of ["everything", "", null]) expect(await set(gm, bad as string)).toMatchObject({ ok: false });
    expect(await set(ann, "numbers")).toMatchObject({ ok: false });
    // and that one's own choice
    const patch = ann.next("token:updated");
    expect(await update(gm, orc.id, { hpView: "nothing" })).toEqual({ ok: true });
    expect(await patch).toEqual({ id: orc.id, patch: { res: {}, notes: "", blur: { as: "nothing" } } });
    await update(gm, orc.id, { hpView: null });
    expect((await tokens(ann, t))[0].blur.as).toBe("words");
  });

  it("revealed, it comes the same way", async () => {
    const { gm, ann, hp, put } = await party();
    const orc = await put(gm, "Orc", { hidden: true, res: { [hp]: { v: 5, m: 5 } }, notes: "boss" });
    const added = ann.next("token:added");
    await update(gm, orc.id, { hidden: false });
    expect(await added).toMatchObject({ res: {}, notes: "", blur: { as: "words", condition: "Unhurt" } });
  });

  it("isn't about players' tokens, or characters", async () => {
    const { t, gm, ann, watcher, hp, put } = await party();
    const res = { [hp]: { v: 3, m: 9 } };
    const nortella = await put(ann, "Nortella", { res, notes: "mine" });
    const made = await gm.http("POST", "/api/characters", { name: "Hero" });
    await put(gm, "Hero", { res, notes: "also", character: (made.body as any).character.id });
    const by = Object.fromEntries((await tokens(watcher, t)).map(x => [x.name, x]));
    for (const name of ["Nortella", "Hero"]) { expect(by[name].res).toEqual(res); expect(by[name].notes).not.toBe(""); expect(by[name]).not.toHaveProperty("blur"); }
    expect(await update(ann, nortella.id, { hpView: "nothing" })).toMatchObject({ ok: false });
    expect(await update(gm, nortella.id, { hpView: "nothing" })).toMatchObject({ ok: false });
    await ann.ack("token:update", { id: nortella.id, patch: { blur: { as: "nothing" }, res: { [hp]: { v: 2, m: 9 } } } });
    expect((await tokens(watcher, t)).find(x => x.name === "Nortella")).toMatchObject({ res: { [hp]: { v: 2, m: 9 } } });
  });

  it("is kept with the table, and only those who run it are told the choice", async () => {
    const { t, gm, ann } = await party();
    await set(gm, "bars");
    expect(await gm.ask("settings:get", { session_id: t }, "settings:state")).toMatchObject({ monsterHp: "bars" });
    const seen = ann.listen("settings:state");
    ann.socket.emit("settings:get", { session_id: t });
    await pause(150);
    expect(seen).toEqual([]);
    await pause(1700);
    const [row] = await query("SELECT settings FROM session_scenes WHERE session_id = ?", [t]);
    expect(typeof row.settings === "string" ? JSON.parse(row.settings) : row.settings).toMatchObject({ monsterHp: "bars" });
  });
});

describe("the arithmetic", () => {
  const tok = (v: number | null, m: number | null = 20) => ({ res: { 7: { v, m } } });
  it("words", () => {
    expect([20, 25, 19, 15, 14, 10, 9, 5, 4, 1, 0, -3].map(v => conditionOf(tok(v), [7]))).toEqual(
      ["Unhurt", "Unhurt", "Hurt", "Hurt", "Wounded", "Wounded", "Badly wounded", "Badly wounded", "Near death", "Near death", "Down", "Down"]);
    expect([tok(null), tok(5, null), tok(5, 0)].map(t => conditionOf(t, [7]))).toEqual([undefined, undefined, undefined]);
    expect(conditionOf({ res: { 8: { v: 1, m: 1 }, 7: { v: 0, m: 1 } } }, [7, 8])).toBe("Down");       // the first bar
  });
  it("bars are in tenths, and empty only at zero", () => {
    const t = { ...tok(1, 200), owner: "u:1", notes: "", character: null } as unknown as Token;
    expect(playersToken(t, "bars", "owner", [7]).res).toEqual({ 7: { v: 10, m: 100 } });
    expect(playersToken({ ...t, res: { 7: { v: 0, m: 9 } } }, "bars", "owner", [7]).res).toEqual({ 7: { v: 0, m: 100 } });
  });
  it("who is a monster", () => {
    expect([["owner", null], ["master", null], [null, null], ["player", null], ["spectator", null], ["admin", 5]].map(([r, c]) => isMonster({ character: c as number | null }, r as string)))
      .toEqual([true, true, true, false, false, false]);
    expect(hpViewOf({ hpView: "nothing" }, "words", "player")).toBe("numbers");
    expect(hpViewOf({ character: 5, hpView: "bars" }, "words", "admin")).toBe("bars");
  });
});
