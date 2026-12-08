// Public tables: the Public checkbox, the table's card, and the Session Finder.
import { describe, expect, it } from "vitest";
import { Person, invite, member, table, unique, useServer, user } from "./support/server";

useServer();

const friday = "0".repeat(140) + "1111" + "0".repeat(24);           // Friday 20:00–24:00 UTC
const card = (p: Person, t: string, body: object) => p.http("POST", `/api/finder/${t}`, body);
const listed = (p: Person, t: string, on = true) => p.http("PATCH", `/api/finder/${t}/public`, { public: on });
const find = async (p: Person, q: Record<string, string>) =>
  ((await p.http("GET", `/api/finder?${new URLSearchParams(q)}`)).body as any[]).map(c => c.id);

/** A public table with a card. */
async function publicTable(owner: Person, fields: object) {
  const t = await table(owner);
  expect((await card(owner, t, { languages: ["en"], hours: friday, playerSpots: 2, spectatorSpots: 0, ...fields })).status).toBe(200);
  expect((await listed(owner, t)).status).toBe(200);
  return t;
}

describe("a table's card", () => {
  it("is edited by its owner and admins, cleaned up", async () => {
    const owner = await user(), t = await table(owner);
    const admin = await member(owner, t, "admin"), player = await member(owner, t, "player");
    expect((await card(admin, t, { system: "  D&D <5e> ", languages: ["xx", "pt", "en"], about: "Hi\r\n\n\n\nall",
      playerSpots: 120, spectatorSpots: -3 })).status).toBe(200);
    const { body } = await owner.http("GET", `/api/finder/${t}`);
    expect(body).toMatchObject({ public: false, card: { id: t, system: "D&D 5e", languages: ["pt", "en"], about: "Hi\n\nall",
      playerSpots: 99, spectatorSpots: 0, owner: { id: owner.id } } });
    expect(body.card.hours).toHaveLength(168);
    expect((await card(player, t, {})).status).toBe(403);
    expect((await listed(player, t)).status).toBe(403);
    expect((await player.http("GET", `/api/finder/${t}`)).status).toBe(403);
    expect((await card(owner, t, { hours: "12" })).status).toBe(400);
    expect((await admin.http("GET", "/api/finder/mine")).body).toEqual([{ id: t, name: expect.any(String), public: false }]);
  });
});

describe("the Session Finder", () => {
  it("lists public tables with open spots of the kind you look for", async () => {
    const system = unique("Sys"), owner = await user(), me = await user();
    const play = await publicTable(owner, { system, playerSpots: 1 });
    const watch = await publicTable(owner, { system, playerSpots: 0, spectatorSpots: 4 });
    const hidden = await publicTable(owner, { system });
    await listed(owner, hidden, false);
    expect(await find(me, { system })).toEqual([play]);
    expect(await find(me, { system, mode: "spectate" })).toEqual([watch]);
    expect(await find(owner, { system })).toEqual([]);                 // not your own tables
  });

  it("filters by system, language and the hours you're free", async () => {
    const system = unique("Fate"), owner = await user(), me = await user();
    const t = await publicTable(owner, { system, languages: ["pt", "en"] });
    expect(await find(me, { system: system.slice(1).toLowerCase() })).toEqual([t]);
    expect(await find(me, { system, language: "pt" })).toEqual([t]);
    expect(await find(me, { system, language: "ja" })).toEqual([]);
    expect(await find(me, { system, hours: "0".repeat(139) + "1".repeat(29) })).toEqual([t]);
    expect(await find(me, { system, hours: "0".repeat(141) + "1".repeat(27) })).toEqual([]);   // misses 20:00
    expect(await find(me, { system: "%" })).not.toContain(t);           // not a wildcard
  });

  it("hides tables you're at, were banned from, or whose owner blocked you", async () => {
    const system = unique("Gurps"), owner = await user(), at = await user(), blocked = await user(), other = await user();
    const t = await publicTable(owner, { system });
    await invite(owner, at, t, "player");
    await owner.http("POST", "/api/friends/block", { user_id: blocked.id });
    expect(await find(blocked, { system })).toEqual([]);
    expect(await find(at, { system })).toEqual([]);
    expect(await find(other, { system })).toEqual([t]);
    expect((await other.http("GET", `/api/finder/${t}/owner-picture`)).status).toBe(404);   // public, but no picture
    await listed(owner, t, false);
    expect((await other.http("GET", `/api/finder/${t}/owner-picture`)).status).toBe(403);
  });

  it("leaves the play search once the player slots are taken; the Manage window decides requests", async () => {
    const system = unique("Slots"), owner = await user(), me = await user(), other = await user();
    const t = await publicTable(owner, { system, playerSpots: 1, spectatorSpots: 1 });
    expect((await me.http("POST", `/api/session-access/${t}/request`, { wants: "spectator" })).status).toBe(200);
    const { body: waiting } = await owner.http("GET", `/api/session-access/${t}/requests`);
    expect(waiting).toEqual([expect.objectContaining({ wants: "spectator", guest: false })]);
    expect((await me.http("GET", `/api/session-access/${t}/requests`)).status).toBe(403);
    expect((await owner.http("POST", `/api/session-access/${t}/requests/${waiting[0].request_id}`,
      { approve: true, role: "spectator" })).status).toBe(200);
    expect((await owner.http("GET", `/api/session-access/${t}/requests`)).body).toEqual([]);
    expect(await find(other, { system })).toEqual([t]);
    expect(await find(other, { system, mode: "spectate" })).toEqual([]);           // its one spectator slot is taken
    await invite(owner, other, t, "player");
    expect(await find(await user(), { system })).toEqual([]);                     // and its one player slot
    expect((await owner.http("GET", `/api/finder/${t}`)).body.card).toMatchObject({ players: 1, spectators: 1, playerSpots: 1 });
  });

  it("needs you logged in", async () => {
    expect((await new Person().http("GET", "/api/finder")).status).toBe(401);
  });
});
