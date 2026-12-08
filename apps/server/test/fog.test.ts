// The fog of war: who draws it, and monsters under it, of which players get no trace.
import { describe, expect, it } from "vitest";
import { packFog, unpackFog, type Fog, type FogOp } from "@criticaltable/shared";
import { flushScenes, Person, guest, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const names = async (p: Person, t: string) => (await tokens(p, t)).map(x => x.name).sort();
const fightOf = async (p: Person, t: string) => await p.ask("fight:get", { session_id: t }, "fight:state") as any;
const on = { cols: 100, rows: 100, cw: 10, ch: 10, x0: 0, y0: 0 };
const coverAll: FogOp = { kind: "all", cover: true, on }, revealAll: FogOp = { kind: "all", cover: false };
/** The cells are 70 px: uncovers (or covers) from x to x + w, top to bottom. */
const strip = (x: number, w: number, cover = false, group?: string): FogOp => ({ kind: "rect", cover, group, on, a: { x, y: 0 }, b: { x: x + w, y: 1000 } });
const draw = (p: Person, op: unknown) => p.ack("fog:draw", { op });
const fogOf = async (p: Person) => unpackFog((await p.ask("fog:get", {}, "fog:state")).fog as Fog | null);
async function put(p: Person, t: string, name: string, x: number, extra: object = {}) {
  expect(await p.ack("token:add", { asset: image, name, x, y: 70, ...extra })).toEqual({ ok: true });
  return (await tokens(p, t)).find(k => k.name === name) as any;
}
function record(p: Person) {
  const all: any[] = [];
  p.socket.onAny((e, d) => all.push([e, d]));
  return all;
}
async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const [master, ann, watcher] = [await member(gm, t, "master"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  const gus = await guest(gm, t);
  for (const p of [gm, master, ann, watcher, gus]) await p.enter(t);
  return { t, gm, master, ann, watcher, gus };
}

describe("the fog", () => {
  it("is drawn by those who run the table, the same for everyone, and kept", async () => {
    const { t, gm, master, ann, watcher, gus } = await party();
    const got = [ann, gus, gm].map(p => p.next("fog:op"));
    expect(await draw(gm, coverAll)).toEqual({ ok: true });
    for (const op of await Promise.all(got)) expect(op).toEqual(coverAll);
    expect(await draw(master, strip(0, 100))).toEqual({ ok: true });
    for (const p of [ann, watcher, gus]) {
      expect(await draw(p, revealAll)).toEqual({ ok: false, error: "Only the owner, an admin or the master can do that" });
      expect(await p.ack("fog:undo", {})).toMatchObject({ ok: false });
    }
    const m = (await fogOf(ann))!;
    expect([m.bits.slice(0, 12).join(""), m.bits.reduce((a, b) => a + b, 0)]).toEqual(["000000000011", 9000]);
    for (const bad of [null, {}, { kind: "rect" }, { kind: "poly", points: 7 }]) expect(await draw(gm, bad)).toMatchObject({ ok: false });
    const late = await member(gm, t, "player"), entered = late.next("map:enter");
    await late.enter(t);
    expect((await entered).fog).toEqual(packFog(m));
    await flushScenes();
    const [row] = await query("SELECT fog FROM session_maps WHERE session_id = ?", [t]);
    expect(typeof row.fog === "string" ? JSON.parse(row.fog) : row.fog).toEqual(packFog(m));
    await draw(gm, revealAll);
    expect(await fogOf(ann)).toBeNull();
  });

  it("is undone, what belongs together at once", async () => {
    const { gm, ann } = await party();
    const covered = async () => (await fogOf(gm))?.bits.reduce((a, b) => a + b, 0) ?? null;
    await draw(gm, coverAll);
    for (const x of [0, 100, 200]) await draw(gm, strip(x, 100, false, "stroke 1"));
    await draw(gm, strip(0, 100, true));
    expect(await covered()).toBe(8000);
    const told = ann.next("fog:state");
    expect(await gm.ack("fog:undo", {})).toEqual({ ok: true });
    expect(unpackFog((await told).fog)!.bits.reduce((a, b) => a + b, 0)).toBe(7000);
    await gm.ack("fog:undo", {});
    expect(await covered()).toBe(10000);
    await gm.ack("fog:undo", {});
    expect(await covered()).toBeNull();
    expect(await gm.ack("fog:undo", {})).toEqual({ ok: false, error: "There's nothing to undo" });
  });

  it("belongs to a map, and is copied with it", async () => {
    const { t, gm } = await party();
    await draw(gm, coverAll);
    const entered = gm.next("map:enter");
    await gm.ack("map:add", { name: "Cave" });
    expect((await entered).fog).toBeNull();
    const { maps } = await gm.ask("room:join", { session_id: t }, "map:list");
    await gm.ack("map:copy", { map: maps[0].id });
    const list = (await gm.ask("room:join", { session_id: t }, "map:list")).maps, copy = gm.next("map:enter");
    await gm.ack("map:look", { map: list[1].id });
    expect(unpackFog((await copy).fog)!.bits.every(b => b === 1)).toBe(true);
  });
});

describe("under the fog", () => {
  it("monsters vanish for players and come back; players' tokens stay", async () => {
    const { t, gm, master, ann, gus } = await party();
    const orc = await put(gm, t, "Orc", 70);
    await put(ann, t, "Nortella", 140);
    const gone = gus.next("token:removed"), marked = master.next("token:updated");
    await draw(gm, coverAll);
    expect(await gone).toEqual({ id: orc.id });
    expect(await marked).toEqual({ id: orc.id, patch: { fogged: true } });
    expect(await names(ann, t)).toEqual(["Nortella"]);
    expect(await names(master, t)).toEqual(["Nortella", "Orc"]);
    const back = ann.next("token:added");
    await draw(gm, strip(60, 100));
    expect(await back).toMatchObject({ id: orc.id, name: "Orc" });
    await gm.ack("fog:undo", {});
    expect(await names(ann, t)).toEqual(["Nortella"]);
    await draw(gm, revealAll);
    expect(await names(ann, t)).toEqual(["Nortella", "Orc"]);
  });

  it("they appear and vanish as they move, and as the grid changes", async () => {
    const { t, gm, master, ann } = await party();
    await draw(gm, coverAll);
    await draw(gm, strip(0, 140));
    const orc = await put(gm, t, "Orc", 350);
    expect(orc.fogged).toBe(true);
    expect(await names(ann, t)).toEqual([]);
    const back = ann.next("token:added"), told = gm.next("token:updated");
    await gm.ack("token:update", { id: orc.id, patch: { x: 70 } });
    expect(await back).toMatchObject({ id: orc.id, x: 70 });
    expect(await told).toEqual({ id: orc.id, patch: { fogged: false } });
    const gone = ann.next("token:removed");
    await master.ack("token:update", { id: orc.id, patch: { x: 280 } });
    expect(await gone).toEqual({ id: orc.id });
    await gm.ack("token:update", { id: orc.id, patch: { x: 140, size: 1 } });
    expect(await names(ann, t)).toEqual([]);
    await gm.ack("token:update", { id: orc.id, patch: { x: 70, size: 3 } });      // one of its cells is out
    expect(await names(ann, t)).toEqual(["Orc"]);
    await gm.ack("token:update", { id: orc.id, patch: { x: 140, size: 1 } });
    const bigger = ann.next("token:removed").catch(() => "nothing");
    await gm.ask("grid:confirm", { width: 20, height: 20 }, "grid:confirm:success");
    expect(await names(ann, t)).toEqual([]);
    await gm.ack("token:update", { id: orc.id, patch: { x: 120 } });               // with small cells it's out
    expect(await names(ann, t)).toEqual(["Orc"]);
    await gm.ask("grid:confirm", { width: 70, height: 70 }, "grid:confirm:success");
    expect(await names(ann, t)).toEqual([]);
    await bigger;
  });

  it("one that's hidden stays hidden when uncovered", async () => {
    const { t, gm, ann } = await party();
    const spy = await put(gm, t, "Spy", 70, { hidden: true });
    const heard = record(ann);
    await draw(gm, coverAll);
    await draw(gm, revealAll);
    await pause(150);
    expect(JSON.stringify(heard)).not.toContain(spy.id);
    expect(await names(ann, t)).toEqual([]);
  });

  it("players get no trace: moves, rolls, effects, turns, rulers, names, maps", async () => {
    const { t, gm, master, ann, watcher, gus } = await party();
    await put(ann, t, "Nortella", 0);
    await ann.ack("fight:set", { id: (await tokens(ann, t))[0].id, init: 5 });
    await draw(gm, coverAll);
    const heard = [ann, watcher, gus].map(record);
    const orc = await put(gm, t, "Grishnak", 700, { notes: "ambush" });
    await gm.ack("token:update", { id: orc.id, patch: { x: 770, name: "Grishnak II" } });
    gm.socket.emit("token:measure", { id: orc.id, points: [{ x: 0, y: 0 }, { x: 70, y: 0 }] });
    await gm.ack("chat:send", { text: "/r initiative:@Grishnak II:20" });
    await gm.ack("effect:add", { id: orc.id, name: "sneaking", turns: 1 });
    await gm.ack("fight:next", { turn: null });
    expect((await fightOf(master, t)).turn).toBe(orc.id);
    expect(await fightOf(ann, t)).toMatchObject({ turn: null, round: 0, order: [{ init: 5 }] });
    await gm.ack("fight:next", { turn: orc.id });
    for (const p of [ann, gus]) {
      expect(await p.ack("token:update", { id: orc.id, patch: { x: 1 } })).toEqual({ ok: false, error: "That token is gone" });
      expect(await p.ack("chat:send", { text: "/r effect:@Grishnak II:found" })).toMatchObject({ ok: false });
      await p.ask("room:join", { session_id: t }, "map:enter");
      await p.ask("chat:history", { session_id: t }, "chat:history");
    }
    await gm.ack("token:remove", { id: orc.id });
    await pause();
    for (const all of heard) for (const trace of [orc.id, "Grishnak", "ambush", "sneaking"]) expect(JSON.stringify(all).includes(trace), trace).toBe(false);
  });

  it("sent to another map, they're under that one's fog, or not", async () => {
    const { t, gm, ann } = await party();
    await draw(gm, coverAll);
    const orc = await put(gm, t, "Orc", 70), first = (await gm.ask("room:join", { session_id: t }, "map:list")).active;
    const entered = gm.next("map:enter");
    await gm.ack("map:add", { name: "Cave" });
    const cave = (await entered).id;
    await gm.ack("token:send", { id: orc.id, map: cave, at: { x: 500, y: 500 } });
    expect((await tokens(gm, t))[0].fogged).toBeUndefined();
    const heard = record(ann);
    await gm.ack("token:send", { id: orc.id, map: first, at: { x: 500, y: 500 } });
    await pause(100);
    expect(heard).toEqual([]);
    expect(await names(ann, t)).toEqual([]);
  });
});
