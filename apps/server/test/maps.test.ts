// Several maps per session: who manages them, who sees what, and tokens going from one to another.
import { describe, expect, it } from "vitest";
import { ensureSchema } from "../src/schema";
import { flushScenes, Person, guest, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const image = (n: string) => ({ assetId: n.repeat(64), name: `${n}-file.png`, mime: "image/png", size: 1234 });
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const names = async (p: Person, t: string) => (await tokens(p, t)).map(x => x.name);
const at = { x: 500, y: 500 };
const rejoin = (p: Person, t: string, map?: string) => p.ask("room:join", { session_id: t, map }, "map:list") as Promise<{ maps: any[]; active: string }>;
async function put(p: Person, t: string, name: string, extra: object = {}) {
  expect(await p.ack("token:add", { asset: image("a"), name, ...extra })).toEqual({ ok: true });
  return (await tokens(p, t)).find(x => x.name === name) as any;
}
async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const [master, ann, watcher] = [await member(gm, t, "master"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  const gus = await guest(gm, t);
  for (const p of [gm, master, ann, watcher, gus]) await p.enter(t);
  const list = (p = gm) => rejoin(p, t);
  const first = (await list()).active;
  /** a new map; the gm goes there */
  const add = async (name: string, more: object = {}) => {
    const entered = gm.next("map:enter");
    expect(await gm.ack("map:add", { name, ...more })).toEqual({ ok: true });
    return (await entered).id as string;
  };
  const look = (p: Person, map: string) => p.ack("map:look", { map });
  return { t, gm, master, ann, watcher, gus, first, add, look, list };
}

describe("the list of maps", () => {
  it("starts with one; those who run the table add, rename, order, copy and delete", async () => {
    const { t, gm, master, first, add, list } = await party();
    expect((await list()).maps.map(m => m.name)).toEqual(["Map 1"]);
    const told = master.next("map:list");
    const cave = await add("Cave", { type: "image", asset: image("b"), grid: { width: 50, height: 50 } });
    expect((await told).maps).toMatchObject([{ id: first }, { id: cave, name: "Cave", background: { type: "image" }, tokens: [] }]);
    await put(gm, t, "Bat");
    expect(await master.ack("map:rename", { map: cave, name: " Deep cave<b> " })).toEqual({ ok: true });
    expect(await master.ack("map:copy", { map: cave })).toEqual({ ok: true });
    expect(await master.ack("map:move", { map: cave, before: first })).toEqual({ ok: true });
    const { maps } = await list();
    expect(maps.map(m => [m.name, m.tokens.map((x: any) => x.name)])).toEqual([["Deep caveb", ["Bat"]], ["Map 1", []], ["Deep caveb copy", ["Bat"]]]);
    expect(maps[2].tokens[0].id).not.toBe(maps[0].tokens[0].id);
    expect(await gm.ack("map:remove", { map: first })).toEqual({ ok: false, error: "The players are on this map" });
    expect(await gm.ack("map:remove", { map: maps[2].id })).toEqual({ ok: true });
    expect(await gm.ack("map:rename", { map: cave, name: " " })).toMatchObject({ ok: false });
    expect(await gm.ack("map:look", { map: maps[2].id })).toEqual({ ok: false, error: "That map is gone" });
    await flushScenes();
    expect((await query("SELECT name, sort_order FROM session_maps WHERE session_id = ? ORDER BY sort_order", [t]))).toEqual(
      [{ name: "Deep caveb", sort_order: 0 }, { name: "Map 1", sort_order: 1 }]);
  });

  it("isn't for players, spectators and guests", async () => {
    const { ann, watcher, gus, first, add } = await party();
    const cave = await add("Cave");
    for (const p of [ann, watcher, gus])
      for (const [e, d] of [["map:look", { map: cave }], ["map:add", { name: "x" }], ["map:rename", { map: first, name: "x" }], ["map:move", { map: cave, before: first }],
        ["map:copy", { map: cave }], ["map:remove", { map: cave }], ["map:show", { map: cave, tokens: [], at }], ["token:send", { id: "x", map: cave, at }]] as const)
        expect(await p.ack(e, d), e).toEqual({ ok: false, error: "Only the owner, an admin or the master can do that" });
  });

  it("isn't deleted with players' tokens on it; whoever looked at it goes back", async () => {
    const { t, gm, ann, first, add, look, master } = await party();
    const nortella = await put(ann, t, "Nortella"), cave = await add("Cave");
    expect(await gm.ack("token:send", { id: nortella.id, map: cave, at })).toEqual({ ok: true });
    expect(await gm.ack("map:remove", { map: cave })).toEqual({ ok: false, error: "Nortella is on this map: drag it to another one first" });
    await gm.ack("token:send", { id: nortella.id, map: first, at });
    await look(master, cave);
    const back = master.next("map:enter");
    expect(await gm.ack("map:remove", { map: cave })).toEqual({ ok: true });
    expect(await back).toMatchObject({ id: first, tokens: [{ name: "Nortella" }] });
    expect(await names(gm, t)).toEqual(["Nortella"]);
  });
});

describe("a table from before there were several maps", () => {
  it("becomes the first map, once, and keeps its old row as it was", async () => {
    const gm = await user();
    const t = await table(gm), one = { id: "old", asset: image("a"), name: "Old friend", size: 1, x: 5, y: 6, res: {}, crop: { scale: 1, x: 0, y: 0 }, notes: "", owner: `u:${gm.id}` };
    const background = { type: "image", asset: image("b") }, fight = { order: [{ id: "old", init: 3 }], turn: "old", round: 2 };
    await query("INSERT INTO session_scenes (session_id, background, grid, tokens, fight, settings) VALUES (?, ?, ?, ?, ?, ?)",
      [t, JSON.stringify(background), JSON.stringify({ width: 44 }), JSON.stringify([one]), JSON.stringify(fight), JSON.stringify({ monsterHp: "bars" })]);
    await ensureSchema();
    await ensureSchema();
    const entered = gm.next("map:enter");
    await gm.enter(t);
    expect(await entered).toMatchObject({ background, grid: { width: 44 }, tokens: [one], fight });
    expect((await rejoin(gm, t)).maps.map(m => m.name)).toEqual(["Map 1"]);
    expect(await gm.ask("settings:get", { session_id: t }, "settings:state")).toMatchObject({ monsterHp: "bars" });
    expect((await query("SELECT JSON_LENGTH(tokens) AS n FROM session_scenes WHERE session_id = ?", [t]))[0].n).toBe(1);
  });
});

describe("another map", () => {
  it("is prepared without players getting a trace of it", async () => {
    const { t, gm, master, ann, watcher, gus, first, look } = await party();
    await put(ann, t, "Nortella");
    const heard = [ann, watcher, gus].map(p => { const all: any[] = []; p.socket.onAny((e, d) => all.push([e, d])); return [p, all] as const; });
    const entered = gm.next("map:enter");
    await gm.ack("map:add", { name: "Dragon's lair", type: "image", asset: image("c") });
    const lair = (await entered).id;
    const dragon = await put(gm, t, "Smaug", { notes: "asleep" });
    await gm.ask("grid:confirm", { width: 55 }, "grid:confirm:success");
    await gm.ack("picture:add", { type: "image", asset: image("d") });
    await gm.ack("token:update", { id: dragon.id, patch: { x: 99 } });
    gm.socket.emit("token:measure", { id: dragon.id, points: [{ x: 0, y: 0 }, { x: 70, y: 0 }] });
    await gm.ack("chat:send", { text: "/r initiative:@Smaug+9" });
    await gm.ack("effect:add", { id: dragon.id, name: "sleeping", turns: 1 });
    await gm.ack("fight:next", { turn: null });
    await gm.ack("fight:next", { turn: dragon.id });
    for (const p of [ann, gus]) {
      expect(await p.ack("token:update", { id: dragon.id, patch: { x: 1 } })).toEqual({ ok: false, error: "That token is gone" });
      expect(await p.ack("chat:send", { text: "/r effect:@Smaug:found" })).toMatchObject({ ok: false });
      p.socket.emit("room:join", { session_id: t, map: lair });
      await tokens(p, t);
      p.socket.emit("fight:get", { session_id: t });
      p.socket.emit("chat:history", { session_id: t });
    }
    await pause();
    for (const [p, all] of heard) {
      const text = JSON.stringify(all);
      for (const trace of [lair, dragon.id, "Smaug", "asleep", "lair", "sleeping", "c".repeat(64), "d".repeat(64), "map:list"]) expect(text.includes(trace), `${p.name} got "${trace}"`).toBe(false);
      if (p !== watcher) expect(text).toContain("Nortella");
    }
    // and the master, still with the players, only gets the list
    expect(await names(master, t)).toEqual(["Nortella"]);
    await look(master, lair);
    expect(await names(master, t)).toEqual(["Smaug"]);
    expect((await master.ask("chat:history", { session_id: t }, "chat:history")).messages.every((m: any) => m.private)).toBe(true);
    expect((await rejoin(master, t, first)).active).toBe(first);
    expect((await ann.http("GET", `/api/session-asset/${t}/${"d".repeat(64)}`)).status).toBe(404);
  });

  it("keeps its own tokens, grid and turns", async () => {
    const { t, gm, first, add, look } = await party();
    const wolf = await put(gm, t, "Wolf");
    await gm.ack("fight:set", { id: wolf.id, init: 5 });
    await gm.ack("fight:next", { turn: null });
    const cave = await add("Cave");
    expect(await gm.ask("fight:get", { session_id: t }, "fight:state")).toEqual({ order: [], turn: null, round: 0 });
    await put(gm, t, "Bat");
    const entered = gm.next("map:enter");
    await look(gm, first);
    expect(await entered).toMatchObject({ id: first, tokens: [{ name: "Wolf" }], fight: { turn: wolf.id, round: 1 } });
    expect((await rejoin(gm, t)).maps.map(m => [m.id, m.fighting])).toEqual([[first, true], [cave, false]]);
  });

  it("is left at once by someone who no longer runs the table", async () => {
    const { t, gm, master, first, add, look } = await party();
    const cave = await add("Cave");
    await look(master, cave);
    const out = master.next("role:changed");
    gm.socket.emit("members:setRole", { session_id: t, key: `u:${master.id}`, role: "player" });
    await out;
    const all: any[] = [];
    master.socket.onAny((e, d) => all.push([e, d]));
    await put(gm, t, "Bat");
    expect(await names(master, t)).toEqual([]);
    const entered = master.next("map:enter");
    master.socket.emit("room:join", { session_id: t, map: cave });
    expect((await entered).id).toBe(first);
    expect(JSON.stringify(all)).not.toContain("Bat");
  });
});

describe("showing a map", () => {
  it("takes everyone there, with the players' tokens that were chosen", async () => {
    const { t, gm, master, ann, watcher, gus, first, add } = await party();
    const nortella = await put(ann, t, "Nortella", { res: {} }), mouse = await put(gus, t, "Mouse"), wolf = await put(gm, t, "Wolf");
    for (const x of [nortella, wolf]) await gm.ack("fight:set", { id: x.id, init: 5 });
    await gm.ack("fight:next", { turn: null });
    await gm.ack("effect:add", { id: nortella.id, name: "slow", turns: 3 });
    await gm.ack("effect:add", { id: nortella.id, name: "cursed", turns: null });
    const cave = await add("Cave", { grid: { width: 50, height: 50 } });
    await put(gm, t, "Bat", { hidden: true });
    const entered = [ann, watcher, gus, master, gm].map(p => p.next("map:enter"));
    expect(await gm.ack("map:show", { map: cave, tokens: [nortella.id, wolf.id, "nobody"], at })).toEqual({ ok: true });
    const states = await Promise.all(entered);
    for (const s of states.slice(0, 3)) {
      expect([s.id, s.tokens.map((x: any) => x.name), s.fight.round]).toEqual([cave, ["Nortella"], 0]);       // not the wolf, not the hidden bat
      expect(s.tokens[0].effects.map((e: any) => e.name)).toEqual(["cursed"]);                                 // the fight ended
      expect([s.tokens[0].x % 50, s.tokens[0].y % 50, Math.abs(s.tokens[0].x - 500) <= 50]).toEqual([0, 0, true]);
    }
    for (const s of states.slice(3)) expect(s.tokens.map((x: any) => x.name)).toEqual(["Bat", "Nortella"]);
    expect(await ann.ack("token:update", { id: nortella.id, patch: { x: 100 } })).toEqual({ ok: true });
    expect(await gus.ack("token:update", { id: mouse.id, patch: { x: 100 } })).toEqual({ ok: false, error: "That token is gone" });
    const l = await rejoin(gm, t);
    expect([l.active, l.maps.map(m => m.tokens.map((x: any) => x.name))]).toEqual([cave, [["Mouse", "Wolf"], ["Bat", "Nortella"]]]);
    expect(l.maps[0].fighting).toBe(false);
    await flushScenes();
    expect(await query("SELECT active_map FROM session_scenes WHERE session_id = ?", [t])).toEqual([{ active_map: cave }]);
    expect(first).not.toBe(cave);
  });

  it("leaves alone those who look at a third one", async () => {
    const { gm, master, first, add, look } = await party();
    const cave = await add("Cave"), attic = await add("Attic");
    await look(master, attic);
    await look(gm, first);
    const seen = master.listen("map:enter");
    await gm.ack("map:show", { map: cave, tokens: [], at });
    await pause(150);
    expect(seen).toEqual([]);
  });
});

describe("dragging a token to another map", () => {
  it("works for monsters and players, and it's only in one place", async () => {
    const { t, gm, ann, gus, first, add, look } = await party();
    const nortella = await put(ann, t, "Nortella"), ogre = await put(gm, t, "Ogre"), cave = await add("Cave");
    await look(gm, first);
    const gone = gus.listen("token:removed");
    for (const x of [nortella, ogre]) expect(await gm.ack("token:send", { id: x.id, map: cave, at })).toEqual({ ok: true });
    await pause(100);
    expect(gone).toEqual([{ id: nortella.id }, { id: ogre.id }]);
    expect(await names(ann, t)).toEqual([]);
    const back = gus.next("token:added");
    await gm.ack("token:send", { id: ogre.id, map: first, at });
    expect(await back).toMatchObject({ name: "Ogre", notes: "" });
    expect((await rejoin(gm, t)).maps.map(m => m.tokens.map((x: any) => x.name))).toEqual([["Ogre"], ["Nortella"]]);
    expect(await gm.ack("token:send", { id: "nope", map: cave, at })).toEqual({ ok: false, error: "That token is gone" });
  });

  it("a hidden one is never told", async () => {
    const { t, gm, ann, first, add, look } = await party();
    const spy = await put(gm, t, "Spy", { hidden: true }), cave = await add("Cave");
    await look(gm, first);
    const all: any[] = [];
    ann.socket.onAny((e, d) => all.push([e, d]));
    await gm.ack("token:send", { id: spy.id, map: cave, at });
    await gm.ack("token:send", { id: spy.id, map: first, at });
    await pause(150);
    expect(all).toEqual([]);
  });
});

describe("walls", () => {
  it("those who run the table draw and erase them; everyone on the map hears", async () => {
    const { gm, ann } = await party();
    const heard = ann.next("scene:walls"), mine = gm.next("scene:walls");
    expect(await gm.ack("wall:add", { walls: [{ a: { x: 0, y: 0 }, b: { x: 200, y: 0 } }, { a: { x: 5, y: 5 }, b: { x: 5, y: 5 } }] })).toEqual({ ok: true });
    const { walls } = await mine;
    expect(walls).toMatchObject([{ a: { x: 0, y: 0 }, b: { x: 200, y: 0 } }]);
    expect((await heard).walls).toEqual(walls.map(({ picture: _, ...w }: any) => w));        // not which map: it may be hidden
    expect(await ann.ack("wall:add", { walls: [{ a: { x: 0, y: 0 }, b: { x: 9, y: 9 } }] })).toMatchObject({ ok: false });
    const gone = gm.next("scene:walls");
    expect(await gm.ack("wall:remove", { ids: [walls[0].id] })).toEqual({ ok: true });
    expect((await gone).walls).toEqual([]);
  });

  it("go with the map they're drawn on, and are saved where they went", async () => {
    const { gm, ann, first } = await party();
    const pictures = gm.next("scene:pictures");
    expect(await gm.ack("picture:add", { type: "image", asset: image("e"), x: 0, y: 0, w: 200, h: 100 })).toEqual({ ok: true });
    const map = (await pictures).pictures[0];
    const drawn = gm.next("scene:walls");
    await gm.ack("wall:add", { walls: [{ a: { x: 10, y: 10 }, b: { x: 50, y: 10 } }, { a: { x: 300, y: 0 }, b: { x: 400, y: 0 } }] });
    expect((await drawn).walls).toMatchObject([{ picture: map.id }, { picture: "" }]);
    // moved and mirrored: the one on it goes along, the other stays; players don't learn which map
    let mine = gm.next("scene:walls"), heard = ann.next("scene:walls");
    expect(await gm.ack("picture:update", { id: map.id, patch: { x: 100, flipX: true } })).toEqual({ ok: true });
    expect((await mine).walls).toMatchObject([{ a: { x: 290, y: 10 }, b: { x: 250, y: 10 } }, { a: { x: 300, y: 0 }, b: { x: 400, y: 0 } }]);
    expect((await heard).walls.some((w: any) => "picture" in w)).toBe(false);
    // a quarter turn clockwise about its middle (as the page does it)
    mine = gm.next("scene:walls");
    await gm.ack("picture:update", { id: map.id, patch: { turn: 270, w: 100, h: 200, x: 150, y: -50 } });
    const turned = (await mine).walls;
    expect(turned[0]).toMatchObject({ a: { x: 240, y: 140 }, b: { x: 240, y: 100 } });
    await flushScenes();
    const [row] = await query("SELECT walls FROM session_maps WHERE map_id = ?", [first]);
    expect((typeof row.walls === "string" ? JSON.parse(row.walls) : row.walls)[0]).toMatchObject({ a: { x: 240, y: 140 }, picture: map.id });
  });
});

describe("entrance and exits", () => {
  const door = { id: "door", x: 0, y: 0, w: 100, h: 100 };
  it("only those who run the table draw them and hear of them; an exit forgets a scene that's gone", async () => {
    const { t, gm, master, ann, first, add, look } = await party();
    const cave = await add("Cave");
    await look(gm, first);
    let leaked = 0;
    for (const e of ["entrance:state", "exits:state"]) ann.socket.on(e as any, () => { leaked++; });
    const told = master.next("exits:state"), way = master.next("entrance:state");
    expect(await gm.ack("scene:exits", { exits: [{ ...door, to: cave }, { ...door, id: "other", to: "nowhere" }] })).toEqual({ ok: true });
    expect(await gm.ack("scene:entrance", { at: { x: 100, y: 100, w: 200, h: 50 } })).toEqual({ ok: true });
    expect((await told).exits.map((e: any) => e.to)).toEqual([cave, null]);
    expect((await way).at).toEqual({ x: 100, y: 100, w: 200, h: 50 });
    for (const [e, d] of [["scene:exits", { exits: [] }], ["scene:entrance", { at: null }]] as const) expect((await ann.ack(e, d)).ok, e).toBe(false);
    const enter = (p: Person) => p.ask("room:join", { session_id: t }, "map:enter") as Promise<any>;
    const a = await enter(ann), m = await enter(master);
    expect([a.entrance, a.exits, m.exits.length, m.entrance.w]).toEqual([null, [], 2, 200]);
    expect(JSON.stringify(a)).not.toContain(cave);
    await flushScenes();
    expect(JSON.stringify(await query("SELECT exits FROM session_maps WHERE session_id = ?", [t]))).toContain("door");
    const after = master.next("exits:state");
    expect(await gm.ack("map:remove", { map: cave })).toEqual({ ok: true });
    expect((await after).exits.map((e: any) => e.to)).toEqual([null, null]);
    await pause(50);
    expect(leaked).toBe(0);
  });

  it("players sent to a scene stand in its entrance", async () => {
    const { t, gm, ann, first, add, look } = await party();
    const ids = [await put(ann, t, "Ann"), await put(ann, t, "Bob"), await put(ann, t, "Cid")].map(x => x.id);
    const cave = await add("Cave", { grid: { width: 50, height: 50 } });
    expect(await gm.ack("scene:entrance", { at: { x: 1000, y: 1000, w: 150, h: 50 } })).toEqual({ ok: true });
    await look(gm, first);
    const entered = ann.next("map:enter");
    expect(await gm.ack("map:show", { map: cave, tokens: ids, at })).toEqual({ ok: true });
    expect((await entered).tokens.map((x: any) => [x.x, x.y]).sort()).toEqual([[1000, 1000], [1050, 1000], [1100, 1000]]);
  });
});
