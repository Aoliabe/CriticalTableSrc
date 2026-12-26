// Tokens on the table: who may do what, what gets cleaned, what everyone sees, what's kept.
import { describe, expect, it } from "vitest";
import { LIMITS } from "@criticaltable/shared";
import { flushScenes, Person, guest, libraryItem, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const image = (n = 1) => ({ assetId: String(n % 10).repeat(64), name: "orc.png", mime: "image/png", size: 1234 });
const list = async (p: Person, t: string) =>
  (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];

/** An owner, a master, two players and a spectator at one table. */
async function party() {
  const owner = await user();
  const t = await table(owner);
  const [master, ann, bob, watcher] = [
    await member(owner, t, "master"), await member(owner, t, "player"),
    await member(owner, t, "player"), await member(owner, t, "spectator")];
  for (const p of [owner, master, ann, bob, watcher]) await p.enter(t);
  return { t, owner, master, ann, bob, watcher };
}
async function addToken(p: Person, t: string, extra: object = {}) {
  const before = new Set((await list(p, t)).map(x => x.id));
  const r = await p.ack("token:add", { asset: image(), name: "Orc", x: 10, y: 20, ...extra });
  expect(r).toEqual({ ok: true });
  return (await list(p, t)).find(x => !before.has(x.id));
}

describe("adding", () => {
  it("shows it to everyone at the table, owned by whoever added it", async () => {
    const { t, ann, watcher } = await party();
    const seen = watcher.next("token:added");
    const token = await addToken(ann, t);
    expect(token).toMatchObject({ name: "Orc", x: 10, y: 20, size: 1, owner: `u:${ann.id}`, character: null, kind: "pc" });
    expect(await seen).toEqual(token);
  });

  it("works for a guest player", async () => {
    const { t, owner } = await party();
    const g = await (await guest(owner, t)).enter(t);
    expect(await addToken(g, t)).toMatchObject({ owner: expect.stringMatching(/^g:/), kind: "pc" });     // a character, even once they've left
  });

  it("isn't for spectators or for people outside", async () => {
    const { t, watcher } = await party();
    expect((await watcher.ack("token:add", { asset: image() })).ok).toBe(false);
    const stranger = await user();
    expect((await stranger.ack("token:add", { asset: image() })).ok).toBe(false);
    const seen = stranger.listen("token:all");
    stranger.socket.emit("token:list", { session_id: t });
    await pause();
    expect(seen).toEqual([]);
  });

  it.each([
    ["no image", undefined],
    ["a bad fingerprint", { ...image(), assetId: "xyz" }],
    ["a file that's too big", { ...image(), size: 300 * 1024 * 1024 }],
    ["something that isn't a picture", { ...image(), mime: "application/pdf" }],
  ])("refuses %s", async (_what, asset) => {
    const owner = await user();
    const t = await table(owner);
    await owner.enter(t);
    expect((await owner.ack("token:add", { asset })).ok).toBe(false);
    expect(await list(owner, t)).toEqual([]);
  });

  it("only remembers a library item of your own", async () => {
    const { t, ann, bob } = await party();
    const anns = await libraryItem(ann);
    expect((await addToken(ann, t, { asset: { ...image(), lib: anns } })).asset.lib).toBe(anns);
    expect((await addToken(bob, t, { asset: { ...image(), lib: anns } })).asset.lib).toBeUndefined();
  });
});

describe("changing", () => {
  it("players change their own; owner, admin and master change any; spectators none", async () => {
    const { t, owner, master, ann, bob, watcher } = await party();
    const { id } = await addToken(ann, t);
    const move = (p: Person, x: number) => p.ack("token:update", { id, patch: { x } });
    expect((await move(ann, 1)).ok).toBe(true);
    expect((await move(bob, 2)).ok).toBe(false);
    expect((await move(watcher, 3)).ok).toBe(false);
    expect((await move(master, 4)).ok).toBe(true);
    expect((await move(owner, 5)).ok).toBe(true);
    expect((await list(ann, t))[0].x).toBe(5);
  });

  it("follows a live role change", async () => {
    const { t, owner, ann, bob } = await party();
    const { id } = await addToken(ann, t);
    const told = bob.next("role:changed");
    owner.socket.emit("members:setRole", { session_id: t, key: `u:${bob.id}`, role: "master" });
    await told;
    expect((await bob.ack("token:update", { id, patch: { x: 9 } })).ok).toBe(true);
  });

  it("sends only the change to the others, and not back to you", async () => {
    const { t, ann, bob } = await party();
    const { id } = await addToken(ann, t);
    const mine = ann.listen("token:updated");
    const theirs = bob.next("token:updated");
    await ann.ack("token:update", { id, patch: { x: 70, y: 140 } });
    expect(await theirs).toEqual({ id, patch: { x: 70, y: 140 } });
    expect(mine).toEqual([]);
  });

  it("keeps as many resources as a system may have", async () => {
    const { t, ann } = await party(), { id } = await addToken(ann, t);
    const res = Object.fromEntries(Array.from({ length: LIMITS.resources + 5 }, (_, i) => [i + 1, { v: i, m: null }]));
    await ann.ack("token:update", { id, patch: { res } });
    expect(Object.keys((await list(ann, t))[0].res)).toHaveLength(LIMITS.resources);
  });

  it("keeps values within limits and drops what isn't a token field", async () => {
    const { t, ann } = await party();
    const { id } = await addToken(ann, t);
    await ann.ack("token:update", { id, patch: {
      name: "n".repeat(60), notes: "x".repeat(600), size: 99, x: 1e9, y: "oops",
      crop: { scale: 9, x: 9, y: -9 }, res: { 1: { v: "7", m: 10 }, nope: { v: 1, m: 1 } },
      owner: "u:1", id: "other", admin: true,
    } });
    const token = (await list(ann, t))[0];
    expect(token).toMatchObject({
      id, owner: `u:${ann.id}`, size: 6, x: 100000, y: 20, res: { 1: { v: 7, m: 10 } },
      crop: { scale: 4, x: 9, y: -9 },     // the same limits as a portrait
    });
    expect(token.name).toHaveLength(40);
    expect(token.notes).toHaveLength(500);
    expect(Object.keys(token.res)).toEqual(["1"]);
    expect(token).not.toHaveProperty("admin");
  });

  it("keeps whether its picture already has a border", async () => {
    const { t, owner, ann } = await party();
    expect(await addToken(ann, t)).not.toHaveProperty("ownBorder");      // as before: the table draws one
    const { id } = await addToken(owner, t, { ownBorder: true, kind: "monster" });
    const now = async () => (await list(owner, t)).find(x => x.id === id).ownBorder;
    expect(await now()).toBe(true);
    await owner.ack("token:update", { id, patch: { ownBorder: "no" } });
    expect(await now()).toBe(true);
    await owner.ack("token:update", { id, patch: { ownBorder: false } });
    expect(await now()).toBe(false);
  });

  it("can't reach a token of another table", async () => {
    const a = await party(), b = await party();
    const { id } = await addToken(a.ann, a.t);
    expect(await b.owner.ack("token:update", { id, patch: { x: 1 } })).toMatchObject({ ok: false });
    await b.owner.ack("token:remove", { id });
    expect(await list(a.ann, a.t)).toHaveLength(1);
  });
});

describe("character sheets on tokens", () => {
  const character = async (p: Person) => (await p.http("POST", "/api/characters", { name: "Aria" })).body.character.id as number;

  it("links only your own character, and unlinks it", async () => {
    const { t, ann, bob } = await party();
    const mine = await character(ann), theirs = await character(bob);
    const { id } = await addToken(ann, t);
    expect((await ann.ack("token:update", { id, patch: { character: theirs } })).ok).toBe(false);
    expect((await ann.ack("token:update", { id, patch: { character: mine } })).ok).toBe(true);
    expect((await list(ann, t))[0].character).toBe(mine);
    expect((await ann.ack("token:update", { id, patch: { character: null } })).ok).toBe(true);
    expect((await addToken(ann, t, { character: theirs })).character).toBeNull();
  });

  it("only owner, admin and master show or hide it for the table", async () => {
    const { t, ann, master } = await party();
    const { id } = await addToken(ann, t);
    expect((await ann.ack("token:update", { id, patch: { sheetShared: true } })).ok).toBe(false);
    expect((await master.ack("token:update", { id, patch: { sheetShared: true } })).ok).toBe(true);
    expect((await list(ann, t))[0].sheetShared).toBe(true);
  });
});

describe("removing", () => {
  it("your own, or any for who runs the table", async () => {
    const { t, ann, bob, master, watcher } = await party();
    const one = await addToken(ann, t), two = await addToken(ann, t);
    expect((await bob.ack("token:remove", { id: one.id })).ok).toBe(false);
    expect((await watcher.ack("token:remove", { id: one.id })).ok).toBe(false);
    const seen = bob.next("token:removed");
    expect((await ann.ack("token:remove", { id: one.id })).ok).toBe(true);
    expect(await seen).toEqual({ id: one.id });
    expect((await master.ack("token:remove", { id: two.id })).ok).toBe(true);
    expect(await list(ann, t)).toEqual([]);
  });

  it("twice is fine", async () => {
    const { t, ann } = await party();
    const { id } = await addToken(ann, t);
    await ann.ack("token:remove", { id });
    expect(await ann.ack("token:remove", { id })).toEqual({ ok: true });
  });

  it("many at once: all or none, told once", async () => {
    const { t, ann, bob, master } = await party();
    const [one, two, three] = [await addToken(ann, t), await addToken(ann, t), await addToken(bob, t)];
    expect((await ann.ack("token:removeMany", { ids: [one.id, three.id] })).ok).toBe(false);
    expect(await list(ann, t)).toHaveLength(3);
    const seen = master.next("token:removedMany");
    expect(await master.ack("token:removeMany", { ids: [one.id, two.id, two.id, "nobody", 7] })).toEqual({ ok: true });
    expect((await seen).ids.sort()).toEqual([one.id, two.id].sort());
    expect((await list(bob, t)).map(x => x.id)).toEqual([three.id]);
  });
});

describe("the live ruler", () => {
  it("reaches the others with your name, and isn't stored", async () => {
    const { t, ann, bob } = await party();
    const { id } = await addToken(ann, t);
    const seen = bob.next("token:measured");
    ann.socket.emit("token:measure", { id, points: [{ x: 1, y: 2 }, { x: "bad", y: 0 }] });
    expect(await seen).toEqual({ id, points: [{ x: 1, y: 2 }], who: ann.name });
    expect(JSON.stringify(await list(ann, t))).not.toContain("points");
  });

  it("only from someone who may move that token", async () => {
    const { t, ann, bob } = await party();
    const { id } = await addToken(ann, t);
    const seen = ann.listen("token:measured");
    bob.socket.emit("token:measure", { id, points: [{ x: 1, y: 2 }] });
    await pause();
    expect(seen).toEqual([]);
  });
});

describe("keeping the table", () => {
  it("saves tokens to the database", async () => {
    const { t, ann } = await party();
    const token = await addToken(ann, t);
    await ann.ack("token:update", { id: token.id, patch: { x: 350 } });
    await flushScenes();
    const [row] = await query("SELECT tokens FROM session_maps WHERE session_id = ?", [t]);
    const saved = typeof row.tokens === "string" ? JSON.parse(row.tokens) : row.tokens;
    expect(saved).toEqual([{ ...token, x: 350 }]);
  });

  it("loads a saved table when someone opens it (as after a restart)", async () => {
    const owner = await user();
    const t = await table(owner);
    const saved = { id: "abc", asset: image(3), name: "Old friend", size: 2, x: 5, y: 6, res: {}, crop: { scale: 1, x: 0, y: 0 }, notes: "", owner: `u:${owner.id}`, character: null };
    const grid = { width: 40, height: 40, show: true, perCell: 1.5, unit: "m" }, background = { type: "image", asset: image(4) };
    await query("INSERT INTO session_maps (map_id, session_id, name, background, tokens) VALUES (UUID(), ?, 'Old', ?, ?)", [t, JSON.stringify(background), JSON.stringify([saved])]);
    await query(`INSERT INTO grid_settings (map_id, grid_type, cell_width, cell_height, show_grid, grid_color, grid_alpha, per_cell, unit, diagonals)
      SELECT map_id, 'orthogonal', 40, 40, 1, '#000000', 0.6, 1.5, 'm', 'one' FROM session_maps WHERE session_id = ?`, [t]);
    const arrives = owner.next("map:enter");
    await owner.enter(t);
    expect(await arrives).toMatchObject({ background, grid, tokens: [saved] });
    expect(await list(owner, t)).toEqual([saved]);
  });
});

describe("the map and the grid", () => {
  it("who runs the table saves the grid; it's kept within limits, and shared", async () => {
    const { t, master, ann, owner } = await party();
    const seen = ann.next("grid:update");
    const { grid } = await master.ask("grid:confirm", { type: "hex", width: 99999, height: 40, color: "red", unit: "m", session_id: "x" }, "grid:confirm:success");
    expect(grid).toEqual({ type: "hex", width: 1000, height: 40, show: false, color: "#000000", alpha: 0.6,
      xOffset: 0, yOffset: 0, perCell: 5, unit: "ft", diagonals: "one" });        // measured as the table is
    expect(await seen).toEqual(grid);
    const late = await member(owner, t, "player");
    const arrives = late.next("map:enter");
    await late.enter(t);
    expect((await arrives).grid).toEqual(grid);
  });

  it("players and spectators change neither the grid nor the map", async () => {
    const { ann, bob, watcher, master } = await party();
    for (const p of [ann, watcher]) await p.ask("grid:confirm", { width: 50 }, "grid:confirm:error");
    const background = { type: "image", asset: image(5) };
    const quiet = master.listen("scene:pictures");
    for (const p of [ann, watcher]) expect(await p.ack("picture:add", background)).toMatchObject({ ok: false });
    await pause();
    expect(quiet).toEqual([]);
    const seen = bob.next("scene:pictures");
    expect(await master.ack("picture:add", background)).toEqual({ ok: true });
    expect((await seen).pictures).toMatchObject([{ type: "image", x: 0, y: 0, hidden: false }]);
  });
});
