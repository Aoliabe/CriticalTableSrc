// Handouts: who manages them, who sees which, and taking one back.
import { describe, expect, it } from "vitest";
import { Person, guest, libraryItem, member, pause, table, useServer, user } from "./support/server";

useServer();

const url = (t: string, more = "") => `/api/session-handouts/${t}${more}`;
const image = (n: string, mime = "image/png") => ({ assetId: n.repeat(64), name: "map.png", mime, size: 1234 });
const list = async (p: Person, t: string) => ((await p.http("GET", url(t))).body as any).handouts as any[];
const titles = async (p: Person, t: string) => (await list(p, t)).map(h => h.title);
const show = (p: Person, t: string, id: number, to: unknown) => p.http("POST", url(t, `/${id}/show`), { to });
const change = (p: Person, t: string, id: number, c: object) => p.http("PATCH", url(t, `/${id}`), c);
async function add(p: Person, t: string, h: object) {
  const r = await p.http("POST", url(t), h);
  expect(r.status).toBe(200);
  return (r.body as any).handout as any;
}
async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const [master, ann, bob, watcher] = [await member(gm, t, "master"), await member(gm, t, "player"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  const gus = await guest(gm, t);
  for (const p of [gm, master, ann, bob, watcher, gus]) await p.enter(t);
  const gusKey = (await gm.ask("members:list", { session_id: t }, "members:data")).members.find((m: any) => m.guest).k as string;
  return { t, gm, master, ann, bob, watcher, gus, gusKey };
}
function record(p: Person) {
  const all: any[] = [];
  p.socket.onAny((e, d) => all.push([e, d]));
  return all;
}

describe("handouts", () => {
  it("are made, changed and deleted by those who run the table; nobody else knows of them", async () => {
    const { t, gm, master, ann, bob, watcher, gus } = await party();
    const heard = [ann, bob, watcher, gus].map(record), told = master.next("handout:put");
    const h = await add(gm, t, { title: " Old map ", text: "X marks\r\nit\u0007", asset: image("a") });
    expect(h).toMatchObject({ title: "Old map", text: "X marks\nit", asset: { assetId: "a".repeat(64), by: `u:${gm.id}` }, to: [] });
    expect(await told).toEqual(h);
    expect((await change(master, t, h.id, { title: "Older map", asset: null })).body).toMatchObject({ handout: { title: "Older map", asset: null } });
    for (const p of [ann, watcher, gus]) {
      expect(await list(p, t)).toEqual([]);
      for (const r of [await p.http("POST", url(t), { title: "x" }), await change(p, t, h.id, { title: "x" }), await show(p, t, h.id, "all"), await p.http("DELETE", url(t, `/${h.id}`))])
        expect(r.status).toBe(403);
    }
    expect((await (await user()).http("GET", url(t))).status).toBe(403);
    await master.http("DELETE", url(t, `/${h.id}`));
    expect(await list(gm, t)).toEqual([]);
    await pause(150);
    expect(heard.flat()).toEqual([]);
  });

  it("open for everyone they're shown to, stay with them, and are taken back", async () => {
    const { t, gm, ann, bob, watcher, gus } = await party();
    const h = await add(gm, t, { title: "Wanted", asset: image("b") });
    const opened = [ann, bob, watcher, gus].map(p => p.next("handout:show")), got = ann.next("handout:put");
    expect((await show(gm, t, h.id, "all")).status).toBe(200);
    expect(await Promise.all(opened)).toEqual(Array(4).fill({ id: h.id }));
    expect(await got).toEqual({ id: h.id, title: "Wanted", text: "", asset: h.asset });           // not who else
    for (const p of [ann, watcher, gus]) expect(await titles(p, t)).toEqual(["Wanted"]);
    const late = await member(gm, t, "player");
    expect(await titles(late, t)).toEqual(["Wanted"]);
    const changed = bob.next("handout:put");
    await change(gm, t, h.id, { title: "Wanted!" });
    expect((await changed).title).toBe("Wanted!");
    const gone = [ann, gus].map(p => p.next("handout:gone"));
    await change(gm, t, h.id, { to: [] });
    expect(await Promise.all(gone)).toEqual([{ id: h.id }, { id: h.id }]);
    for (const p of [ann, watcher, gus, late]) expect(await list(p, t)).toEqual([]);
  });

  it("a secret one leaves no trace with the others", async () => {
    const { t, gm, ann, bob, gus, gusKey } = await party();
    const heard = record(bob);
    const h = await add(gm, t, { title: "Letter", text: "Trust nobody" });
    const opened = [ann, gus].map(p => p.next("handout:show"));
    await show(gm, t, h.id, [`u:${ann.id}`, gusKey, "nonsense", 7]);
    await Promise.all(opened);
    expect((await list(gm, t))[0].to).toEqual([`u:${ann.id}`, gusKey]);
    expect(await titles(gus, t)).toEqual(["Letter"]);
    await change(gm, t, h.id, { text: "Trust Bob" });
    await change(gm, t, h.id, { to: [gusKey] });
    expect(await list(ann, t)).toEqual([]);
    await gm.http("DELETE", url(t, `/${h.id}`));
    await pause(150);
    expect(heard).toEqual([]);
    expect((await show(gm, t, h.id, "all")).status).toBe(404);
    const other = await add(gm, t, { title: "x" });
    for (const nobody of [[], "everyone", undefined]) expect((await show(gm, t, other.id, nobody)).status).toBe(400);
  });

  it("hold a picture, a video or a PDF, within limits", async () => {
    const { t, gm } = await party();
    for (const mime of ["image/png", "video/mp4", "application/pdf"]) await add(gm, t, { asset: image("c", mime) });
    for (const bad of [image("c", "text/html"), { assetId: "x" }, "file"]) expect((await gm.http("POST", url(t), { asset: bad })).status).toBe(400);
    const h = await add(gm, t, { title: "t".repeat(200), text: "y".repeat(20000) });
    expect([h.title.length, h.text.length]).toEqual([80, 10000]);
  });

  it("hold a YouTube video by its id, with no file", async () => {
    const { t, gm, ann } = await party();
    const tube = (assetId: string) => ({ asset: { assetId, name: "Trailer", mime: "video/x-youtube", size: 5, lib: 7 } });
    for (const bad of ["youtube:short", "youtube:dQw4w9WgXcQ&x", "dQw4w9WgXcQ"]) expect((await gm.http("POST", url(t), tube(bad))).status).toBe(400);
    const h = await add(gm, t, { title: "Trailer", ...tube("youtube:dQw4w9WgXcQ") });
    expect(h.asset).toMatchObject({ assetId: "youtube:dQw4w9WgXcQ", name: "Trailer", mime: "video/x-youtube", size: 0 });
    expect(h.asset.lib).toBeUndefined();
    await show(gm, t, h.id, [`u:${ann.id}`]);
    expect((await list(ann, t))[0].asset.assetId).toBe("youtube:dQw4w9WgXcQ");
  });

  it("their saved copy is only fetched by those who see them", async () => {
    const { t, gm, ann, bob } = await party();
    const lib = await libraryItem(gm);
    const h = await add(gm, t, { title: "Map", asset: { ...image("d"), lib } });
    expect(h.asset.lib).toBe(lib);
    const status = async (p: Person) => (await p.http("GET", `/api/session-asset/${t}/${"d".repeat(64)}`)).status;
    expect(await status(ann)).toBe(404);
    await show(gm, t, h.id, [`u:${ann.id}`]);
    expect(await status(ann)).not.toBe(404);                                       // found (the test's link leads nowhere)
    expect(await status(bob)).toBe(404);
    expect(await status(gm)).not.toBe(404);
  });
});
