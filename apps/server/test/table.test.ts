// What else happens at a table: chat and dice, the resources tokens track, passing files between browsers.
import { describe, expect, it } from "vitest";
import { Person, guest, member, pause, query, table, useServer, user } from "./support/server";

useServer();

async function seated(...roles: string[]) {
  const owner = await user("owner");
  const t = await table(owner);
  await owner.enter(t);
  const people: Person[] = [];
  for (const r of roles) people.push(await (await member(owner, t, r)).enter(t));
  return { owner, t, people };
}

describe("chat", () => {
  it("reaches everyone at the table, with the writer's name, and is kept", async () => {
    const { owner, t, people: [ann] } = await seated("player");
    const got = owner.next("chat:message");
    expect(await ann!.ack("chat:send", { text: "  hello\r\nthere \u0007" })).toEqual({ ok: true });
    expect(await got).toMatchObject({ author: `u:${ann!.id}`, name: ann!.name, kind: "text", body: "hello\nthere", result: null });
    const { messages } = await owner.ask("chat:history", { session_id: t }, "chat:history");
    expect(messages).toMatchObject([{ body: "hello\nthere", name: ann!.name }]);
  });

  it("works for guests and spectators, not for people outside", async () => {
    const { owner, t, people: [watcher] } = await seated("spectator");
    const g = await (await guest(owner, t)).enter(t);
    const got = owner.next("chat:message");
    expect(await g.ack("chat:send", { text: "hi" })).toEqual({ ok: true });
    expect(await got).toMatchObject({ name: "Gina", body: "hi" });
    expect(await watcher!.ack("chat:send", { text: "hi" })).toEqual({ ok: true });
    const stranger = await user();
    expect(await stranger.ack("chat:send", { text: "hi" })).toMatchObject({ ok: false });
    const seen = stranger.listen("chat:history");
    stranger.socket.emit("chat:history", { session_id: t });
    await pause();
    expect(seen).toEqual([]);
  });

  it("refuses empty, long and rushed messages", async () => {
    const { owner } = await seated();
    expect(await owner.ack("chat:send", { text: "  " })).toMatchObject({ ok: false });
    expect(await owner.ack("chat:send", {})).toMatchObject({ ok: false });
    expect(await owner.ack("chat:send", { text: "x".repeat(1001) })).toMatchObject({ ok: false });
    const sent = [];
    for (let i = 0; i < 7; i++) sent.push(await owner.ack("chat:send", { text: "again" }));
    expect(sent.filter(r => r.ok)).toHaveLength(6);
    expect(sent.at(-1)).toEqual({ ok: false, error: "Slow down a little" });
  });

  it("rolls dice itself", async () => {
    const { owner, t } = await seated();
    const got = owner.next("chat:message");
    expect(await owner.ack("chat:send", { text: "/r 2d6+3 sword" })).toEqual({ ok: true });
    const m = await got;
    expect(m).toMatchObject({ kind: "roll", body: "2d6+3 sword" });
    expect(m.result.total).toBeGreaterThanOrEqual(5);
    expect(m.result.total).toBeLessThanOrEqual(15);
    const { messages } = await owner.ask("chat:history", { session_id: t }, "chat:history");
    expect(messages[0].result).toEqual(m.result);
    expect(await owner.ack("chat:send", { text: "/roll nonsense" })).toMatchObject({ ok: false });
  });

  it("can be erased by those who run the table, for everyone", async () => {
    const { owner, t, people: [gm, ann] } = await seated("master", "player");
    const got = owner.next("chat:message");
    await ann!.ack("chat:send", { text: "/r 1d20 sneak" });
    const { id } = await got;
    expect(await ann!.ack("chat:remove", { id })).toMatchObject({ ok: false });
    expect(await gm!.ack("chat:remove", { id: "nope" })).toMatchObject({ ok: false });
    const gone = ann!.next("chat:removed");
    expect(await gm!.ack("chat:remove", { id })).toEqual({ ok: true });
    expect(await gone).toEqual({ id });
    const { messages } = await owner.ask("chat:history", { session_id: t }, "chat:history");
    expect(messages).toEqual([]);
    expect(await owner.ack("chat:remove", { id })).toEqual({ ok: true });          // already gone: nothing happens
  });
});

describe("resources", () => {
  const list = async (p: Person, t: string) =>
    (await p.ask("resources:list", { session_id: t }, "resources:data")).resources as any[];

  it("start with HP; who runs the table changes them, and everyone sees it", async () => {
    const { owner, t, people: [master, player] } = await seated("master", "player");
    const [hp] = await list(player!, t);
    expect(hp).toMatchObject({ name: "HP", kind: "bar", target: true });
    const seen = player!.next("resources:data");
    expect(await master!.ack("resources:save", { session_id: t, resources: [
      { id: null, name: " AC<b> ", color: "red", kind: "value" }, { id: hp.id, name: "Life", color: "#00ff00", kind: "bar", target: "yes" },
    ] })).toEqual({ ok: true });
    const now = (await seen).resources;
    expect(now).toMatchObject([
      { name: "ACb", color: "#e53935", kind: "value", target: false }, { id: hp.id, name: "Life", color: "#00ff00", kind: "bar", target: false }]);
    expect(await owner.ack("resources:save", { session_id: t, resources: [{ ...now[1], target: true }] })).toEqual({ ok: true });
    expect(await list(owner, t)).toMatchObject([{ id: hp.id, target: true }]);
    expect(await owner.ack("resources:save", { session_id: t, resources: [now[1]] })).toEqual({ ok: true });
    expect(await list(owner, t)).toEqual([now[1]]);
  });

  it("refuse bad lists and people who don't run the table", async () => {
    const { owner, t, people: [player] } = await seated("player");
    const save = (p: Person, resources: unknown) => p.ack("resources:save", { session_id: t, resources });
    const one = (name: string) => ({ id: null, name, color: "#000000", kind: "bar" });
    expect(await save(player!, [one("A")])).toMatchObject({ ok: false });
    for (const bad of [[], "x", [one("")], [one("A"), one("a")], Array.from({ length: 20 }, (_, i) => one("R" + i))])
      expect(await save(owner, bad)).toMatchObject({ ok: false });
    expect(await list(owner, t)).toMatchObject([{ name: "HP" }]);
  });

  it("of one table can't be changed from another", async () => {
    const mine = await seated(), theirs = await seated();
    const [hp] = await list(theirs.owner, theirs.t);
    await list(mine.owner, mine.t);
    expect(await mine.owner.ack("resources:save", { session_id: mine.t, resources: [{ ...hp, name: "Stolen" }] })).toEqual({ ok: true });
    expect(await list(theirs.owner, theirs.t)).toEqual([hp]);
  });
});

describe("passing files between browsers", () => {
  const assetId = "d".repeat(64);

  it("asks someone at the table who has it", async () => {
    const { owner, people: [ann] } = await seated("player");
    owner.socket.emit("asset:have", { assetId });
    await pause(100);
    const asked = owner.next("asset:send");
    ann!.socket.emit("asset:want", { assetId });
    expect(await asked).toEqual({ assetId, to: ann!.socket.id });

    const signal = ann!.next("asset:signal");
    owner.socket.emit("asset:signal", { target: ann!.socket.id, transferId: "t1", kind: "offer", data: { sdp: "x" } });
    expect(await signal).toEqual({ from: owner.socket.id, transferId: "t1", kind: "offer", data: { sdp: "x" } });
  });

  it("says so when nobody has it, or the one who had it left", async () => {
    const { owner, people: [ann] } = await seated("player");
    expect(await ann!.ask("asset:want", { assetId }, "asset:unavailable")).toEqual({ assetId });
    owner.socket.emit("asset:have", { assetId });
    await pause(100);
    owner.socket.disconnect();
    await pause(100);
    expect(await ann!.ask("asset:want", { assetId }, "asset:unavailable")).toEqual({ assetId });
  });

  it("stays inside the table", async () => {
    const one = await seated(), two = await seated();
    one.owner.socket.emit("asset:have", { assetId });
    await pause(100);
    expect(await two.owner.ask("asset:want", { assetId }, "asset:unavailable")).toEqual({ assetId });
    const seen = one.owner.listen("asset:signal");
    two.owner.socket.emit("asset:signal", { target: one.owner.socket.id, transferId: "t", kind: "offer", data: {} });
    (await user()).socket.emit("asset:signal", { target: one.owner.socket.id, transferId: "t", kind: "offer", data: {} });
    await pause();
    expect(seen).toEqual([]);
  });

  it("stops for someone who was removed", async () => {
    const { owner, t, people: [ann] } = await seated("player");
    const out = ann!.next("access:revoked");
    owner.socket.emit("members:ban", { session_id: t, key: `u:${ann!.id}` });
    await out;
    expect(await ann!.ack("chat:send", { text: "still here" })).toMatchObject({ ok: false });
    expect(await ann!.ack("token:add", { asset: { assetId, name: "a", mime: "image/png", size: 1 } })).toMatchObject({ ok: false });
    const seen = owner.listen("asset:send");
    owner.socket.emit("asset:have", { assetId });
    await pause(100);
    ann!.socket.emit("asset:want", { assetId });
    await pause();
    expect(seen).toEqual([]);
    expect(await query("SELECT status FROM session_invites WHERE session_id = ? AND user_id = ?", [t, ann!.id])).toEqual([{ status: "banned" }]);
  });
});

describe("the list of sessions", () => {
  it("shows yours and the ones you were invited to, with your role, page by page", async () => {
    const owner = await user(), p = await user();
    const t = await table(owner);
    const own = await table(p);
    expect((await owner.attempt("session:invite", { session_id: t, display_name: p.name, role: "master" })).ok).toBe(true);
    const { sessions, totalPages, page } = await p.ask("session:list", { page: 1, limit: 10 }, "session:list:success");
    expect([totalPages, page]).toEqual([1, 1]);
    const by = Object.fromEntries(sessions.map((s: any) => [s.session_id, s]));
    expect(by[own]).toMatchObject({ role: "owner", is_member: 1, is_new: 1 });
    expect(by[t]).toMatchObject({ role: "master", is_member: 0 });
    const paged = await p.ask("session:list", { page: 2, limit: 1 }, "session:list:success");
    expect(paged).toMatchObject({ totalPages: 2, page: 2 });
    expect(paged.sessions).toHaveLength(1);
  });

  it("odd page numbers are fine", async () => {
    const p = await user();
    const t = await table(p);
    for (const d of [{}, { page: 0, limit: -5 }, { page: "x", limit: "y" }, { limit: 1e9 }])
      expect((await p.ask("session:list", d, "session:list:success")).sessions).toMatchObject([{ session_id: t }]);
  });

  it("the details show the members", async () => {
    const { owner, t, people: [ann] } = await seated("player");
    const d = await owner.ask("session:get_details", { session_id: t }, "session:details");
    expect(d).toMatchObject({ session_id: t, name: "Test table", user_id: owner.id, membersCount: 2 });
    expect(d.members).toEqual([
      { user_id: owner.id, display_name: owner.name, role: "owner", status: "owner" },
      { user_id: ann!.id, display_name: ann!.name, role: "player", status: "accepted" }]);
  });

  it("the details count all the members, not only those on the page", async () => {
    const { owner, t } = await seated("player", "player");
    const d = await owner.ask("session:get_details", { session_id: t, page: 2, limit: 2 }, "session:details");
    expect(d.members).toHaveLength(1);
    expect(d.membersCount).toBe(3);
  });

  it("a table needs a name", async () => {
    const p = await user();
    expect(await p.attempt("session:create", { name: "  " })).toMatchObject({ ok: false });
    expect(await p.attempt("session:create", {})).toMatchObject({ ok: false });
  });
});

describe("light tables", () => {
  it("a table is full unless made light, and says so on sitting down", async () => {
    const owner = await user();
    expect(await owner.ask("session:create", { name: "Plain" }, "session:create:success")).toMatchObject({ mode: "full" });
    expect(await owner.ask("session:create", { name: "Odd", mode: "weird" }, "session:create:success")).toMatchObject({ mode: "full" });
    const { session_id } = await owner.ask("session:create", { name: "Quick", mode: "light" }, "session:create:success");
    expect((await query("SELECT mode FROM sessions WHERE session_id = ?", [session_id]))[0].mode).toBe("light");
    const told = owner.next("session:mode");
    await owner.enter(session_id);
    expect(await told).toEqual({ session_id, mode: "light" });
    expect(await owner.ask("session:get_details", { session_id }, "session:details")).toMatchObject({ mode: "light" });
  });

  it("a new light table starts with one pinned resource, named in the creator's language", async () => {
    const owner = await user();
    const { session_id: pt } = await owner.ask("session:create", { name: "Rápida", mode: "light", lang: "pt" }, "session:create:success");
    const { session_id: en } = await owner.ask("session:create", { name: "Quick", mode: "light" }, "session:create:success");
    const rows = (id: string) => query("SELECT name, targetable, pinned, to_sheet FROM session_resource_types WHERE session_id = ?", [id]);
    expect(await rows(pt)).toEqual([{ name: "PV", targetable: 0, pinned: 1, to_sheet: 0 }]);
    expect(await rows(en)).toEqual([{ name: "HP", targetable: 0, pinned: 1, to_sheet: 0 }]);
  });

  it("only the owner makes a light table full, everyone hears it, and it never goes back", async () => {
    const owner = await user();
    const { session_id: t } = await owner.ask("session:create", { name: "Quick", mode: "light" }, "session:create:success");
    const ann = await member(owner, t, "master");
    await ann.enter(t);
    expect(await ann.attempt("session:makeFull", { session_id: t })).toMatchObject({ ok: false });
    expect((await query("SELECT mode FROM sessions WHERE session_id = ?", [t]))[0].mode).toBe("light");
    const heard = ann.next("session:mode");
    expect(await owner.attempt("session:makeFull", { session_id: t })).toMatchObject({ ok: true });
    expect(await heard).toEqual({ session_id: t, mode: "full" });
    expect(await owner.attempt("session:makeFull", { session_id: t })).toMatchObject({ ok: true });
    expect((await query("SELECT mode FROM sessions WHERE session_id = ?", [t]))[0].mode).toBe("full");
  });

  it("refuses what a light table doesn't have, until it's made full", async () => {
    const owner = await user();
    const { session_id: t } = await owner.ask("session:create", { name: "Quick", mode: "light" }, "session:create:success");
    await owner.enter(t);
    const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
    const no = { ok: false, error: "A light table doesn't have that" };
    expect(await owner.ack("token:add", { asset: image, name: "Orc" })).toEqual({ ok: true });
    const { tokens } = await owner.ask("token:list", { session_id: t }, "token:all");
    const orc = (tokens as any[]).find(x => x.name === "Orc");
    for (const [e, d] of [["map:add", { name: "Cave" }], ["wall:add", { walls: [] }], ["fog:draw", { op: {} }], ["map:lights", { lights: [] }],
      ["draw:add", { drawing: {} }], ["chat:attack", {}], ["effect:add", { id: orc.id, name: "Prone", turns: null }],
      ["token:add", { asset: image, name: "Aria", character: 1 }], ["token:update", { id: orc.id, patch: { character: 1 } }]] as const)
      expect([e, await owner.ack(e as any, d)]).toEqual([e, no]);
    expect(await owner.ack("token:update", { id: orc.id, patch: { name: "Big orc", character: null } })).toEqual({ ok: true });
    const note = await owner.http("POST", `/api/session-notes/${t}`);
    expect([note.status, note.body]).toEqual([403, { error: "A light table doesn't have that" }]);

    expect(await owner.attempt("session:makeFull", { session_id: t })).toMatchObject({ ok: true });
    expect(await owner.ack("map:add", { name: "Cave" })).toEqual({ ok: true });
    expect((await owner.http("POST", `/api/session-notes/${t}`)).status).toBe(200);
  });
});
