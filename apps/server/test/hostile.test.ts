// Clients that don't follow the rules: missing or wrong-shaped data must never crash the server or fool it.
import { describe, expect, it } from "vitest";
import { Person, member, pause, query, table, useServer, user } from "./support/server";

useServer();

// vitest reports an unhandled error as a failed run; in real life it would end the server's process
const events = [
  "access:watch", "access:list", "access:decide", "asset:have", "asset:want", "asset:signal", "asset:source",
  "fight:get", "fight:roll", "fight:set", "fight:move", "fight:remove", "fight:next", "fight:back", "fight:end", "effect:add", "effect:remove", "settings:get", "settings:set",
  "map:look", "map:add", "map:rename", "map:move", "map:copy", "map:remove", "map:show", "token:send", "fog:get", "fog:draw", "fog:undo",
  "picture:add", "picture:update", "picture:move", "picture:remove", "wall:add", "wall:remove", "scene:entrance", "scene:exits", "chat:history", "chat:send", "chat:outside", "chat:attack", "chat:damage", "chat:target", "chat:apply", "grid:change", "grid:confirm", "invite:create", "invite:list",
  "invite:revoke", "members:list", "members:setRole", "members:ban", "resources:list", "resources:save", "room:join",
  "session:create", "session:list", "session:get_details", "session:delete", "session:answerInvite", "session:schedule",
  "session:invite", "session:changeRole", "session:removeMember", "token:list", "token:add", "token:update",
  "token:measure", "token:remove", "token:removeMany",
  "draw:add", "draw:move", "draw:get", "draw:remove", "draw:clear", "tool:ruler", "tool:ping",
  "music:get", "music:add", "music:rename", "music:move", "music:remove", "music:play", "music:pause", "music:stop", "music:seek", "music:skip", "music:set",
];
const junk: unknown[][] = [[], [null], [undefined], [7], ["text"], [[]], [{}],
  [{ session_id: {}, id: {}, request_id: {}, key: {}, patch: null, points: {}, assetId: {}, target: {}, text: {} }],
  [{ session_id: { toString: "x" }, id: [], request_id: [[]], key: 5, token: {}, name: {}, page: {}, limit: "x" }]];

describe("junk instead of data", () => {
  it.each(events)("%s survives it", async event => {
    const owner = await user();
    const t = await table(owner);
    await owner.enter(t);
    const stranger = await new Person().connect();
    for (const args of junk) {
      owner.socket.emit(event, ...args);
      stranger.socket.emit(event, ...args);
    }
    await pause(150);
    expect((await owner.http("GET", "/api/me")).status).toBe(200);      // still up
    expect(owner.socket.connected).toBe(true);
  });
});

describe("an object instead of an id", () => {
  // MySQL reads `session_id = ?` with { session_id: 1 } as "session_id = session_id = 1": true for every row
  const anyTable = { session_id: 1 };

  it("doesn't touch other people's tables", async () => {
    const victim = await user(), attacker = await user();
    const t = await table(victim);
    const friend = await member(victim, t, "player");
    await table(attacker);                                             // owning any table was enough

    attacker.socket.emit("session:schedule", { session_id: anyTable, scheduled_at: "2031-01-01T10:00" });
    attacker.socket.emit("session:changeRole", { session_id: anyTable, user_id: friend.id, role: "owner" });
    attacker.socket.emit("session:changeRole", { session_id: anyTable, user_id: friend.id, role: "spectator" });
    attacker.socket.emit("session:removeMember", { session_id: anyTable, user_id: friend.id });
    attacker.socket.emit("members:ban", { session_id: anyTable, key: `u:${friend.id}` });
    await pause(400);

    const [row] = await query("SELECT user_id, scheduled_at FROM sessions WHERE session_id = ?", [t]);
    expect(row).toEqual({ user_id: victim.id, scheduled_at: null });
    expect(await victim.access(t)).toMatchObject({ role: "owner" });
    expect(await friend.access(t)).toMatchObject({ status: "member", role: "player" });
  });

  it("opens no door to a table", async () => {
    const victim = await user(), attacker = await user();
    const t = await table(victim);
    await table(attacker);
    const seen = [attacker.listen("members:data"), attacker.listen("session:details"), attacker.listen("chat:history"), attacker.listen("token:all"), attacker.listen("fight:state")];
    for (const e of ["members:list", "session:get_details", "chat:history", "token:list", "fight:get"])
      attacker.socket.emit(e, { session_id: anyTable });
    await pause(300);
    expect(JSON.stringify(seen)).not.toContain(victim.name);
    expect(seen.flat()).toEqual([]);
    expect(await attacker.access(t)).toMatchObject({ status: "none" });
  });

  it("logs nobody in", async () => {
    await user();
    const r = await new Person().http("POST", "/api/login", { email: { email: 1 }, password: "x" });
    expect([400, 401]).toContain(r.status);
  });
});

describe("junk deep inside", () => {
  it("gets an answer, and the table goes on", async () => {
    const owner = await user();
    const t = await table(owner);
    await owner.enter(t);
    const asset = { assetId: "a".repeat(64), name: "a", mime: { toString: "x" }, size: 1 };
    expect(await owner.ack("token:add", { asset })).toMatchObject({ ok: false });
    expect(await owner.ack("token:add", { asset: { ...asset, mime: "image/png" } })).toEqual({ ok: true });
  });
});
