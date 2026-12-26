// Macros: each person's own at each table, and those shared with the table.
import { describe, expect, it } from "vitest";
import { Person, guest, member, table, useServer, user } from "./support/server";

useServer();

const url = (t: string, rest = "") => `/api/session-macros/${t}${rest}`;
const draft = { name: "Hit", icon: "⚔", color: "#AA0000", lines: ["/r attack:@me:Longsword", " %HP left\nof it "] };
const names = async (p: Person, t: string) => ((await p.http("GET", url(t))).body as any).macros.map((m: any) => m.name);

describe("macros", () => {
  it("are kept as they're written, for their owner alone, at that table alone", async () => {
    const gm = await user("gm"), t = await table(gm), other = await table(gm);
    const ann = await member(gm, t, "player"), gus = await guest(gm, t);
    for (const p of [gm, ann, gus]) await p.enter(t);
    const made = await ann.http("POST", url(t), draft);
    expect(made.status).toBe(200);
    const [m] = (made.body as any).macros;
    expect(m).toEqual({ id: expect.any(Number), name: "Hit", icon: "⚔", color: "#aa0000", lines: ["/r attack:@me:Longsword", "%HP left of it"] });
    expect((await gus.http("POST", url(t), { ...draft, name: "Guest's" })).status).toBe(200);
    expect([await names(ann, t), await names(gus, t), await names(gm, t), await names(gm, other)]).toEqual([["Hit"], ["Guest's"], [], []]);
    for (const p of [gm, gus]) {
      expect((await p.http("PATCH", url(t, `/${m.id}`), { ...draft, name: "Mine" })).status).toBe(404);
      expect((await p.http("DELETE", url(t, `/${m.id}`))).status).toBe(404);
    }
    expect((await ann.http("PATCH", url(t, `/${m.id}`), { ...draft, name: "Slash", color: "red" })).body).toMatchObject({ macros: [{ id: m.id, name: "Slash", color: null }] });
    expect((await ann.http("DELETE", url(t, `/${m.id}`))).body).toEqual({ macros: [] });
  });

  it("are for those who play there", async () => {
    const gm = await user("gm"), t = await table(gm), watcher = await member(gm, t, "spectator"), bob = await user("bob");
    await watcher.enter(t);
    for (const p of [watcher, bob]) {
      expect((await p.http("GET", url(t))).status).toBe(403);
      expect((await p.http("POST", url(t), draft)).status).toBe(403);
    }
  });

  it("have a name, 1 to 10 lines of up to 500, and are 50 at most", async () => {
    const gm = await user("gm"), t = await table(gm);
    const wrong = [{ name: " " }, { lines: [] }, { lines: ["  ", 7] }, { lines: "x" }, { lines: Array(11).fill("x") }, { lines: ["x".repeat(501)] }];
    for (const w of wrong) expect((await gm.http("POST", url(t), { ...draft, ...w })).status).toBe(400);
    for (let i = 0; i < 50; i++) expect((await gm.http("POST", url(t), { ...draft, name: `M${i}` })).status).toBe(200);
    expect((await gm.http("POST", url(t), draft)).status).toBe(400);
    expect(await names(gm, t)).toHaveLength(50);
  });

  it("stay in the order they're put", async () => {
    const gm = await user("gm"), t = await table(gm);
    for (const name of ["a", "b", "c"]) await gm.http("POST", url(t), { ...draft, name });
    const ids = ((await gm.http("GET", url(t))).body as any).macros.map((m: any) => m.id);
    await gm.http("POST", url(t, "/order"), { ids: [ids[2], 999999, ids[0], ids[0], "x"] });
    expect(await names(gm, t)).toEqual(["c", "a", "b"]);
    await gm.http("POST", url(t), { ...draft, name: "d" });
    expect(await names(gm, t)).toEqual(["c", "a", "b", "d"]);
  });

  it("shared ones are used by everyone who plays, and changed only by those who run the table", async () => {
    const gm = await user("gm"), t = await table(gm), master = await member(gm, t, "master"), ann = await member(gm, t, "player"), other = await table(gm);
    for (const p of [gm, master, ann]) await p.enter(t);
    const told = ann.listen("macros:changed"), all = async (p: Person) => ((await p.http("GET", url(t))).body as any).macros;
    await ann.http("POST", url(t), { ...draft, name: "Hers" });
    expect((await ann.http("POST", url(t), { ...draft, shared: true })).status).toBe(403);
    const made = await gm.http("POST", url(t), { ...draft, name: "Ours", shared: true, for: ["pc", "x"] }), [ours] = (made.body as any).macros;
    expect(ours).toMatchObject({ name: "Ours", shared: true, for: ["pc"] });
    expect((await all(ann)).map((m: any) => m.name)).toEqual(["Hers", "Ours"]);
    expect(await names(gm, other)).toEqual([]);
    expect((await ann.http("PATCH", url(t, `/${ours.id}`), { ...draft, name: "Mine" })).status).toBe(403);
    expect((await ann.http("DELETE", url(t, `/${ours.id}`))).status).toBe(403);
    const hers = (await all(ann))[0];
    expect((await ann.http("PATCH", url(t, `/${hers.id}`), { ...draft, shared: true })).status).toBe(403);
    // another who runs it changes it, puts them in order and takes one for their own
    expect((await master.http("PATCH", url(t, `/${ours.id}`), { ...draft, name: "All", shared: true })).body).toEqual({ macros: [expect.not.objectContaining({ for: expect.anything() })] });
    await master.http("POST", url(t), { ...draft, name: "Second", shared: true });
    const second = (await all(gm))[1];
    await ann.http("POST", url(t, "/order"), { ids: [second.id, ours.id] });
    expect(await names(gm, t)).toEqual(["All", "Second"]);
    await gm.http("POST", url(t, "/order"), { ids: [second.id, ours.id] });
    expect(await names(gm, t)).toEqual(["Second", "All"]);
    await master.http("PATCH", url(t, `/${ours.id}`), draft);
    expect([await names(gm, t), await names(master, t), await names(ann, t)]).toEqual([["Second"], ["Hit", "Second"], ["Hers", "Second"]]);
    await gm.http("DELETE", url(t, `/${second.id}`));
    expect(await names(ann, t)).toEqual(["Hers"]);
    await expect.poll(() => told.length).toBe(6);
  });

  it("a system file's are shared with the table, leaving those it has by name; only those who run it load them", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
    await ann.enter(t);
    await gm.http("POST", url(t), { ...draft, shared: true });
    const macros = [{ ...draft, name: "HIT", lines: ["other"] }, { name: "Init", lines: ["/r 1d20"], for: ["pc"] }, { name: "init", lines: ["again"] }, { name: "Empty", lines: [] }];
    expect((await ann.http("POST", url(t, "/system"), { macros })).status).toBe(403);
    const told = ann.next("macros:changed");
    expect((await gm.http("POST", url(t, "/system"), { macros })).status).toBe(200);
    await told;
    const got = ((await ann.http("GET", url(t))).body as any).macros;
    expect(got).toEqual([expect.objectContaining({ name: "Hit", shared: true }), { id: expect.any(Number), name: "Init", icon: "", color: null, lines: ["/r 1d20"], shared: true, for: ["pc"] }]);
    await gm.http("POST", url(t, "/system"), { macros: Array.from({ length: 30 }, (_, i) => ({ name: `S${i}`, lines: ["x"] })) });
    expect(await names(gm, t)).toHaveLength(30);
  });

  it("a shared one is hidden from one's own bar alone, and put back", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player"), other = await table(gm);
    await ann.enter(t);
    const { id } = ((await gm.http("POST", url(t), { ...draft, shared: true })).body as any).macros[0], hidden = (r: any) => r.body.macros.map((m: any) => m.hidden);
    const own = ((await gm.http("POST", url(t), draft)).body as any).macros[0].id;
    expect(hidden(await ann.http("POST", url(t, `/${id}/hidden`), { hidden: true }))).toEqual([true]);
    expect(hidden(await ann.http("POST", url(t, `/${id}/hidden`), { hidden: true }))).toEqual([true]);
    expect(hidden(await gm.http("GET", url(t)))).toEqual([undefined, undefined]);
    expect((await ann.http("POST", url(t, `/${own}/hidden`), { hidden: true })).status).toBe(404);
    expect((await gm.http("POST", url(other, `/${id}/hidden`), { hidden: true })).status).toBe(404);
    expect(hidden(await ann.http("POST", url(t, `/${id}/hidden`), { hidden: false }))).toEqual([undefined]);
    await ann.http("POST", url(t, `/${id}/hidden`), { hidden: true });
    expect((await gm.http("DELETE", url(t, `/${id}`))).status).toBe(200);
  });

  it("are 30 shared at most", async () => {
    const gm = await user("gm"), t = await table(gm);
    for (let i = 0; i < 30; i++) expect((await gm.http("POST", url(t), { ...draft, shared: true })).status).toBe(200);
    expect((await gm.http("POST", url(t), { ...draft, shared: true })).status).toBe(400);
    const own = ((await gm.http("POST", url(t), draft)).body as any).macros[0];
    expect((await gm.http("PATCH", url(t, `/${own.id}`), { ...draft, shared: true })).status).toBe(400);
  });
});
