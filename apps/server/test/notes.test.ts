// Notes of a session: private until shared, written only by their author.
import { describe, expect, it } from "vitest";
import { Person, guest, member, pause, table, useServer, user } from "./support/server";

useServer();

const url = (t: string, id?: number) => `/api/session-notes/${t}${id ? `/${id}` : ""}`;
const list = async (p: Person, t: string) => ((await p.http("GET", url(t))).body as any).notes as any[];
const titles = async (p: Person, t: string) => (await list(p, t)).map(n => n.title);
const change = (p: Person, t: string, id: number, c: object) => p.http("PATCH", url(t, id), c);
async function write(p: Person, t: string, c: object) {
  const made = await p.http("POST", url(t));
  expect(made.status).toBe(200);
  const r = await change(p, t, (made.body as any).note.id, c);
  expect(r.status).toBe(200);
  return (r.body as any).note as any;
}
async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const [master, ann, watcher] = [await member(gm, t, "master"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  const gus = await guest(gm, t);
  for (const p of [gm, master, ann, watcher, gus]) await p.enter(t);
  return { t, gm, master, ann, watcher, gus };
}

describe("notes", () => {
  it("are their author's alone until shared, then everyone's", async () => {
    const { t, gm, master, ann, watcher, gus } = await party();
    const note = await write(ann, t, { title: " The king ", text: "lies\r\nto us\u0007" });
    expect(note).toMatchObject({ title: "The king", text: "lies\nto us", shared: false, author: `u:${ann.id}`, name: ann.name });
    const others = [gm, master, watcher, gus], heard = others.map(p => p.listen("note:shown"));
    for (const p of others) {
      expect(await list(p, t)).toEqual([]);
      for (const r of [await change(p, t, note.id, { text: "x" }), await p.http("DELETE", url(t, note.id))])
        expect([r.status, r.body]).toEqual([404, { error: "That note is gone" }]);
    }
    await change(ann, t, note.id, { text: "still mine" });
    await pause(150);
    expect(heard.flat()).toEqual([]);                                            // not even that it changed

    await change(ann, t, note.id, { shared: true });
    await pause(150);
    for (const [i, p] of others.entries()) {
      expect(heard[i]).toMatchObject([{ id: note.id, title: "The king", text: "still mine" }]);
      expect(await titles(p, t)).toEqual(["The king"]);
    }
    const gone = gus.next("note:gone");
    await change(ann, t, note.id, { shared: false });
    expect(await gone).toEqual({ id: note.id, author: `u:${ann.id}` });
    expect(await list(gus, t)).toEqual([]);
    expect(await titles(ann, t)).toEqual(["The king"]);
  });

  it("are changed only by their author; shared ones are removed also by who runs the table", async () => {
    const { t, gm, master, ann, watcher, gus } = await party();
    const note = await write(gus, t, { title: "Map", shared: true });
    for (const p of [gm, master, ann, watcher]) expect((await change(p, t, note.id, { title: "No" })).status).toBe(403);
    for (const p of [ann, watcher]) expect((await p.http("DELETE", url(t, note.id))).status).toBe(403);
    const gone = ann.next("note:gone");
    expect((await master.http("DELETE", url(t, note.id))).status).toBe(200);
    expect(await gone).toEqual({ id: note.id });
    const mine = await write(ann, t, { title: "Mine" });
    expect((await ann.http("DELETE", url(t, mine.id))).status).toBe(200);
    expect(await list(ann, t)).toEqual([]);
  });

  it("are newest first; spectators only read, and strangers nothing", async () => {
    const { t, gm, watcher } = await party(), stranger = await user();
    await write(gm, t, { title: "one", shared: true });
    await write(gm, t, { title: "two", shared: true });
    expect(await titles(watcher, t)).toEqual(["two", "one"]);
    expect((await watcher.http("POST", url(t))).status).toBe(403);
    for (const m of ["GET", "POST"]) expect((await stranger.http(m, url(t))).status).toBe(403);
    const nobody = new Person();
    expect((await nobody.http("GET", url(t))).status).toBe(403);
  });

  it("stay in their session and within limits", async () => {
    const { t, gm } = await party();
    const t2 = await table(gm), note = await write(gm, t, { title: "x".repeat(200), text: "y".repeat(20000), shared: "yes", author: "u:1" });
    expect([note.title.length, note.text.length, note.shared, note.author]).toEqual([80, 10000, false, `u:${gm.id}`]);
    expect((await change(gm, t2, note.id, { title: "moved" })).status).toBe(404);
    for (const id of ["0", "x", "1e9"]) expect((await gm.http("PATCH", `${url(t)}/${id}`, {})).status).toBe(404);
    await gm.ask("session:delete", { session_id: t }, "session:delete:success");
    expect((await gm.http("GET", url(t))).status).toBe(403);
  });
});
