// Drawing on the map, rulers and pings: who may, who hears of it, and what stays.
import { describe, expect, it } from "vitest";
import { Person, guest, member, pause, query, table, until, useServer, user } from "./support/server";

useServer();

const area = (more: object = {}) => ({ kind: "circle", points: [{ x: 70, y: 70 }, { x: 210, y: 70 }], color: "#ff0000", ...more });
const add = (p: Person, drawing: unknown) => p.ack("draw:add", { drawing });
const onMap = async (p: Person, t: string) => (await p.ask("room:join", { session_id: t }, "map:enter")).drawings as any[];
async function party() {
  const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player"), bob = await member(gm, t, "player"), watcher = await member(gm, t, "spectator"), gus = await guest(gm, t);
  for (const p of [gm, ann, bob, watcher, gus]) await p.enter(t);
  return { t, gm, ann, bob, watcher, gus };
}

describe("drawings", () => {
  it("are seen by everyone, and taken away by whoever drew them or runs the table", async () => {
    const { t, gm, ann, bob, watcher, gus } = await party();
    const told = [gm, bob, watcher, gus, ann].map(p => p.next("draw:added"));
    expect(await add(ann, area())).toEqual({ ok: true });
    const [d] = await Promise.all(told);
    expect(d).toMatchObject({ kind: "circle", owner: `u:${ann.id}`, who: ann.name, color: "#ff0000", points: area().points });
    expect(d.under).toBeUndefined();
    expect(await onMap(watcher, t)).toEqual([d]);

    await bob.ack("draw:remove", { id: d.id });
    await bob.ack("draw:clear", { all: true });
    expect((await watcher.ack("draw:remove", { id: d.id })).ok).toBe(false);
    expect((await add(watcher, area())).ok).toBe(false);
    expect(await onMap(bob, t)).toHaveLength(1);

    expect(await add(gus, area({ kind: "free", width: 9, points: Array.from({ length: 1000 }, (_, i) => ({ x: i, y: i })) }))).toEqual({ ok: true });
    const line = (await onMap(bob, t))[1];
    expect(line).toMatchObject({ kind: "free", width: 9, who: "Gina" });
    expect(line.points.length).toBeLessThanOrEqual(400);
    const gone = bob.next("draw:removed");
    await gus.ack("draw:clear", {});
    expect(await gone).toEqual({ ids: [line.id] });
    await gm.ack("draw:remove", { id: d.id });
    expect(await onMap(ann, t)).toEqual([]);
  });

  it("secret ones are only for those who run the table", async () => {
    const { t, gm, ann, watcher } = await party();
    const master = await (await member(gm, t, "master")).enter(t);
    const heard = [ann, watcher].flatMap(p => [p.listen("draw:added"), p.listen("draw:removed")]), told = master.next("draw:added");
    await add(gm, area({ secret: true }));
    const d = await told;
    expect(d).toMatchObject({ secret: true, under: true });
    expect(await onMap(ann, t)).toEqual([]);
    expect(await onMap(master, t)).toEqual([d]);
    await ann.ack("draw:remove", { id: d.id });
    await master.ack("draw:clear", { all: true });
    expect(await onMap(gm, t)).toEqual([]);
    await pause(150);
    expect(heard.flat()).toEqual([]);
    // a player has no secrets
    await add(ann, area({ secret: true }));
    expect((await onMap(watcher, t))[0].secret).toBeUndefined();
  });

  it("are kept within limits, and with their map", async () => {
    const { t, gm, ann } = await party();
    for (const bad of [null, {}, area({ kind: "star" }), area({ points: [] }), area({ points: [{ x: 1, y: 1 }, { x: 1, y: 1 }] }), area({ points: [{ x: "1", y: 1 }, { x: 2, y: 2 }] }), area({ points: [{ x: 1e9, y: 1 }, { x: 2, y: 2 }] })])
      expect((await add(ann, bad)).ok, JSON.stringify(bad)).toBe(false);
    await add(ann, area({ kind: "cone", angle: 400, color: "red;background:url(x)", id: "mine", owner: "u:1", who: "<b>", under: true, points: [{ x: 0, y: 0, z: 5 }, { x: 10, y: 0 }, { x: 99, y: 99 }] }));
    const [d] = await onMap(gm, t);
    expect(d).toEqual({ id: expect.any(String), owner: `u:${ann.id}`, who: ann.name, kind: "cone", angle: 53, color: "#ffd54f", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] });
    expect(d.id).not.toBe("mine");
    await until(async () => (await query("SELECT JSON_LENGTH(drawings) AS n FROM session_maps WHERE session_id = ?", [t]))[0]?.n === 1, "it's saved");

    // another map has its own
    expect(await gm.ack("map:add", { name: "Cave" })).toEqual({ ok: true });
    const maps = await gm.ask("room:join", { session_id: t }, "map:list");
    await gm.ack("map:look", { map: maps.maps.find((m: any) => m.name === "Cave").id });
    await add(gm, area());
    expect(await onMap(ann, t)).toEqual([d]);
  });
});

describe("what follows a token", () => {
  const image = { assetId: "a".repeat(64), name: "x.png", mime: "image/png", size: 10 };
  const put = async (p: Person, t: string, name: string, more: object = {}) => {
    expect(await p.ack("token:add", { asset: image, name, x: 0, y: 0, ...more })).toEqual({ ok: true });
    return (await p.ask("token:list", { session_id: t }, "token:all")).tokens.find((x: any) => x.name === name).id as string;
  };
  const seen = async (p: Person) => (await p.ask("draw:get", {}, "draw:all")).drawings as any[];

  it("is only known to those who see the token", async () => {
    const { t, gm, ann, bob, watcher } = await party();
    const ogre = await put(gm, t, "Ogre", { hidden: true });
    const heard = [ann, bob, watcher].flatMap(p => [p.listen("draw:added")]), told = gm.next("draw:added");
    expect(await add(gm, area({ token: ogre }))).toEqual({ ok: true });
    const d = await told;
    expect(d.token).toBe(ogre);
    await pause(150);
    expect(heard.flat()).toEqual([]);
    expect(await onMap(ann, t)).toEqual([]);
    expect(await seen(bob)).toEqual([]);
    expect((await add(ann, area({ token: ogre }))).ok).toBe(false);       // it isn't there for her
    expect((await ann.ack("draw:move", { id: d.id, points: area().points, token: null })).ok).toBe(false);

    const shown = ann.next("token:added");
    await gm.ack("token:update", { id: ogre, patch: { hidden: false } });
    await shown;
    expect(await seen(ann)).toEqual([d]);
    expect(await onMap(watcher, t)).toEqual([d]);
    const gone = ann.next("draw:removed");
    await gm.ack("token:remove", { id: ogre });
    expect(await gone).toEqual({ ids: [d.id] });
    expect(await onMap(gm, t)).toEqual([]);
  });

  it("is moved, put on another token or taken off it, by whoever may; and goes along to another map", async () => {
    const { t, gm, ann, bob } = await party();
    const mine = await put(ann, t, "Nortella");
    await add(ann, area({ token: mine }));
    const [d] = await onMap(bob, t), points = [{ x: 0, y: 0 }, { x: 140, y: 0 }];
    expect((await bob.ack("draw:move", { id: d.id, points, token: null })).ok).toBe(false);
    const free = bob.next("draw:added");
    expect(await ann.ack("draw:move", { id: d.id, points, token: null })).toEqual({ ok: true });
    expect(await free).toEqual({ ...d, points, token: undefined });
    for (const bad of [{ points: [], token: null }, { points, token: "nobody" }, { points: [{ x: 1, y: 1 }, { x: 1, y: 1 }], token: null }]) expect((await ann.ack("draw:move", { id: d.id, ...bad })).ok).toBe(false);
    expect(await ann.ack("draw:move", { id: d.id, points, token: mine })).toEqual({ ok: true });
    const aside = [{ x: 200, y: 70 }, { x: 340, y: 70 }];
    expect(await ann.ack("draw:move", { id: d.id, points: aside, token: mine })).toEqual({ ok: true });      // away from its middle, it still follows
    expect(await onMap(bob, t)).toEqual([{ ...d, points: aside }]);

    await gm.ack("map:add", { name: "Cave" });
    const cave = (await gm.ask("room:join", { session_id: t }, "map:list")).maps.find((m: any) => m.name === "Cave").id;
    const there = ann.next("map:enter");
    await gm.ack("map:show", { map: cave, tokens: [mine], at: { x: 0, y: 0 } });
    expect((await there).drawings.map((x: any) => x.id)).toEqual([d.id]);
  });
});

describe("rulers and pings", () => {
  it("reach the others on that map, with a name", async () => {
    const { gm, ann, watcher } = await party();
    const heard = [gm, watcher].map(p => p.next("tool:ruled"));
    ann.socket.emit("tool:ruler", { points: [{ x: 0, y: 0 }, { x: 70, y: 0 }, { x: "x" }], color: "#00ff00" });
    for (const r of await Promise.all(heard)) expect(r).toEqual({ key: ann.socket.id, points: [{ x: 0, y: 0 }, { x: 70, y: 0 }], who: ann.name, color: "#00ff00" });
    const pinged = gm.next("tool:pinged");
    ann.socket.emit("tool:ping", { at: { x: 5, y: 6 }, color: "#00ff00", look: true });
    expect(await pinged).toEqual({ at: { x: 5, y: 6 }, who: ann.name, color: "#00ff00" });         // only those who run the table make others look
    const look = ann.next("tool:pinged");
    gm.socket.emit("tool:ping", { at: { x: 5, y: 6 }, look: true });
    expect(await look).toMatchObject({ look: true, who: gm.name });
  });

  it("not from spectators or strangers; a secret ruler only reaches those who run the table; not too many", async () => {
    const { t, gm, ann, watcher } = await party();
    const master = await (await member(gm, t, "master")).enter(t), stranger = await user();
    const heard = [ann.listen("tool:ruled"), ann.listen("tool:pinged")];
    for (const p of [watcher, stranger]) { p.socket.emit("tool:ruler", { points: [{ x: 0, y: 0 }, { x: 70, y: 0 }] }); p.socket.emit("tool:ping", { at: { x: 1, y: 1 } }); }
    const told = master.next("tool:ruled");
    gm.socket.emit("tool:ruler", { points: [{ x: 0, y: 0 }, { x: 70, y: 0 }], secret: true });
    await told;
    await pause(150);
    expect(heard.flat()).toEqual([]);
    for (let i = 0; i < 30; i++) gm.socket.emit("tool:ping", { at: { x: i, y: 1 } });
    await pause(200);
    expect(heard[1]!.length).toBeLessThanOrEqual(8);
  });
});
