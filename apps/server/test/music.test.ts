// Music: who manages it, that everyone hears the same at the same moment, and what players aren't told.
import { describe, expect, it } from "vitest";
import { Person, guest, libraryItem, member, pause, query, table, until, useServer, user } from "./support/server";

useServer();

const file = (n: string, more: object = {}) => ({ assetId: n.repeat(64), name: `the boss dies ${n}.mp3`, mime: "audio/mpeg", size: 1234, ...more });
const song = (n: string, seconds = 60, more: object = {}) => ({ title: `Song ${n}`, seconds, asset: file(n, more) });
const get = (p: Person, t: string) => p.ask("music:get", { session_id: t }, "music:state");
const tracks = async (p: Person, t: string) => { const got = p.next("music:tracks"); p.socket.emit("music:get", { session_id: t }); return (await got).tracks as any[]; };
const ok = async (p: Person, event: string, d: object = {}) => expect(await p.ack(event, d)).toEqual({ ok: true });

async function party(...songs: object[]) {
  const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player"), gus = await guest(gm, t);
  for (const p of [gm, ann, gus]) await p.enter(t);
  for (const s of songs) await ok(gm, "music:add", s);
  return { t, gm, ann, gus, list: songs.length ? await tracks(gm, t) : [] };
}

describe("music", () => {
  it("is managed by those who run the table", async () => {
    const { t, gm, ann, gus, list } = await party(song("a"), song("b"));
    const master = await (await member(gm, t, "master")).enter(t), watcher = await (await member(gm, t, "spectator")).enter(t);
    expect(list.map(x => x.title)).toEqual(["Song a", "Song b"]);
    for (const p of [ann, gus, watcher]) {
      for (const [event, d] of [["add", song("c")], ["rename", { track: list[0].id, title: "x" }], ["move", { track: list[0].id, before: null }], ["remove", { track: list[0].id }],
        ["play", { track: list[0].id }], ["pause", {}], ["stop", {}], ["seek", { position: 1 }], ["skip", {}], ["set", { volume: 1 }]] as const)
        expect((await p.ack(`music:${event}`, d)).ok, event).toBe(false);
      const heard = p.listen("music:tracks");
      await get(p, t);
      expect(heard).toEqual([]);
    }
    await ok(master, "music:rename", { track: list[0].id, title: " The\ninn " });
    await ok(master, "music:move", { track: list[0].id, before: null });
    expect((await tracks(gm, t)).map(x => x.title)).toEqual(["Song b", "The inn"]);
    await ok(master, "music:move", { track: list[0].id, before: list[1].id });
    await ok(master, "music:remove", { track: list[1].id });
    expect((await tracks(gm, t)).map(x => x.title)).toEqual(["The inn"]);
  });

  it("only takes music that can be played, and not from another table", async () => {
    const { gm, t, list } = await party(song("a"));
    for (const bad of [{}, song("b", 0), song("b", NaN), song("b", 1e9), song("b", 60, { mime: "image/png" }), song("b", 60, { mime: "text/html" }), song("b", 60, { size: 61 * 1024 * 1024 }), { title: "x", seconds: 4 }])
      expect((await gm.ack("music:add", bad)).ok).toBe(false);
    const other = await party();
    for (const event of ["play", "remove", "rename", "move"]) expect((await other.gm.ack(`music:${event}`, { track: list[0].id, title: "mine" })).ok, event).toBe(false);
    expect((await tracks(gm, t)).map(x => x.title)).toEqual(["Song a"]);
  });

  it("takes YouTube videos by their id, with no file", async () => {
    const { gm, t } = await party();
    const tube = (assetId: string, more: object = {}) => ({ title: "Tavern", seconds: 180, asset: { assetId, name: "x", mime: "video/x-youtube", size: 0, lib: 7, ...more } });
    for (const bad of [tube("youtube:short"), tube("youtube:dQw4w9WgXcQ&x"), tube("dQw4w9WgXcQ"), { ...tube("youtube:dQw4w9WgXcQ"), seconds: 0 }])
      expect((await gm.ack("music:add", bad)).ok).toBe(false);
    await ok(gm, "music:add", tube("youtube:dQw4w9WgXcQ"));
    const [got] = await tracks(gm, t);
    expect(got).toMatchObject({ title: "Tavern", seconds: 180, asset: { assetId: "youtube:dQw4w9WgXcQ", name: "Tavern", mime: "video/x-youtube", size: 0 } });
    expect(got.asset.lib).toBeUndefined();
  });

  it("plays for everyone; players aren't told its name", async () => {
    const { t, gm, ann, gus, list } = await party(song("a"), song("b"));
    const told = gm.next("music:state"), heard = [ann, gus].map(p => p.next("music:state"));
    await ok(gm, "music:play", { track: list[0].id });
    expect(await told).toMatchObject({ track: { id: list[0].id, title: "Song a" }, playing: true, position: 0, next: { assetId: "b".repeat(64) } });
    for (const m of await Promise.all(heard)) {
      expect(m).toMatchObject({ track: { id: list[0].id, title: "", seconds: 60, asset: { assetId: "a".repeat(64), name: "", mime: "audio/mpeg" } }, playing: true });
      expect(JSON.stringify(m)).not.toMatch(/Song|boss/);
    }
    await pause(400);
    const late = await (await member(gm, t, "player")).enter(t), now = await get(late, t);
    expect(now.position).toBeGreaterThan(0.35);
    expect(now.position).toBeLessThan(5);

    await ok(gm, "music:pause");
    const held = (await get(ann, t)).position;
    await pause(200);
    expect(await get(ann, t)).toMatchObject({ playing: false, position: held });
    await ok(gm, "music:seek", { position: 30 });
    expect(await get(ann, t)).toMatchObject({ playing: false, position: 30 });
    await ok(gm, "music:play");
    expect((await get(ann, t)).position).toBeGreaterThanOrEqual(30);
    await ok(gm, "music:set", { volume: 0.2, repeat: "one" });
    await ok(gm, "music:set", { volume: 9, repeat: "always" });
    expect(await get(ann, t)).toMatchObject({ volume: 1, repeat: "one", playing: true, next: null });
    expect((await get(ann, t)).position).toBeGreaterThanOrEqual(30);
    await ok(gm, "music:stop");
    expect(await get(ann, t)).toMatchObject({ track: null, playing: false, position: 0 });
  });

  it("goes back and forth, and to the next one by itself", async () => {
    const { t, gm, ann, list: [a, b, c] } = await party(song("a", 60), song("b", 0.6), song("c", 60));
    const playing = async () => (await get(ann, t)).track?.id ?? null;
    await ok(gm, "music:play", { track: a.id });
    await ok(gm, "music:skip", { back: true });
    expect(await playing()).toBe(c.id);                          // around
    await ok(gm, "music:skip");
    expect(await playing()).toBe(a.id);
    await ok(gm, "music:seek", { position: 20 });
    await ok(gm, "music:skip", { back: true });
    expect(await playing()).toBe(a.id);                          // its beginning
    await ok(gm, "music:skip");
    expect(await playing()).toBe(b.id);
    await until(async () => (await playing()) === c.id, "the next one");

    await ok(gm, "music:set", { repeat: "one" });
    await ok(gm, "music:play", { track: b.id });
    await pause(1000);
    expect(await get(ann, t)).toMatchObject({ track: { id: b.id }, playing: true });

    await ok(gm, "music:set", { repeat: "off" });
    await ok(gm, "music:move", { track: b.id, before: null });
    await ok(gm, "music:play", { track: b.id });
    await until(async () => (await playing()) === null, "the end of the list");
    await ok(gm, "music:play");
    expect(await playing()).toBe(a.id);
    await ok(gm, "music:remove", { track: a.id });
    expect(await get(ann, t)).toMatchObject({ track: null, playing: false });
  });

  it("rests when nobody is at the table, and is kept", async () => {
    const { t, gm, ann, gus, list } = await party(song("a", 0.5), song("b"));
    await ok(gm, "music:set", { volume: 0.3 });
    await ok(gm, "music:play", { track: list[0].id });
    for (const p of [gm, ann, gus]) p.socket.disconnect();
    await until(async () => {
      const [row] = await query("SELECT state FROM session_music WHERE session_id = ?", [t]), s = typeof row.state === "string" ? JSON.parse(row.state) : row.state;
      return s.playing === false && s.track === list[0].id && s.volume === 0.3;
    }, "it rests");
  });

  it("only gives players the files that play now, or next", async () => {
    const { t, gm, ann, list } = await party(song("a"), song("b"), song("c"));
    const lib = await libraryItem(gm, "image");
    for (const n of ["a", "b", "c"]) gm.socket.emit("asset:source", { assetId: n.repeat(64), lib });
    await until(async () => (await tracks(gm, t)).every(x => x.asset.lib === lib), "they're saved");
    const status = async (p: Person, n: string) => (await p.http("GET", `/api/session-asset/${t}/${n.repeat(64)}`)).status;
    expect(await status(ann, "a")).toBe(404);
    expect(await status(gm, "c")).not.toBe(404);                 // it's looked for, where it's saved
    await ok(gm, "music:play", { track: list[0].id });
    expect(await status(ann, "a")).not.toBe(404);
    expect(await status(ann, "b")).not.toBe(404);
    expect(await status(ann, "c")).toBe(404);
    expect(await status(await user(), "a")).toBe(403);
  });
});
