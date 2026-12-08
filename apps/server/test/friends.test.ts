// Friends: asking, answering, ending, blocking, and finding friends to invite.
import { describe, expect, it } from "vitest";
import { createFriendService } from "../src/features/friends/friends.service";
import { Person, befriend, invite, table, useServer, user } from "./support/server";

useServer();

const names = async (p: Person, path = "") =>
  ((await p.http("GET", `/api/friends/${path}${p.id}?page=1&pageLimit=10`)).body.friends as any[]).map(f => f.display_name);
const ask = (p: Person, name: string) => p.http("POST", "/api/friends/request-by-name", { friendName: name });
const answer = (p: Person, from: Person, accept: boolean) =>
  p.http("POST", "/api/friends/respond", { requests: [{ fromId: String(from.id), accept }] });

describe("a friend request", () => {
  it("is seen by both sides, and accepting makes them friends", async () => {
    const a = await user(), b = await user();
    expect((await ask(a, b.name)).status).toBe(200);
    expect(await names(a, "outgoing/")).toEqual([b.name]);
    expect(await names(b, "incoming/")).toEqual([a.name]);
    expect(await names(a)).toEqual([]);
    expect((await answer(b, a, true)).status).toBe(200);
    expect([await names(a), await names(b)]).toEqual([[b.name], [a.name]]);
    expect([await names(a, "outgoing/"), await names(b, "incoming/")]).toEqual([[], []]);
  });

  it("can be refused, cancelled, and made again", async () => {
    const a = await user(), b = await user();
    await ask(a, b.name);
    await answer(b, a, false);
    expect([await names(a), await names(b, "incoming/")]).toEqual([[], []]);
    await ask(a, b.name);
    expect((await a.http("POST", "/api/friends/cancel", { friendIds: [b.id] })).status).toBe(200);
    expect(await names(b, "incoming/")).toEqual([]);
    expect((await answer(b, a, true)).status).toBe(200);      // too late
    expect(await names(b)).toEqual([]);
  });

  it("needs someone else who exists", async () => {
    const a = await user();
    expect((await ask(a, "nobody at all")).status).toBe(404);
    expect((await ask(a, a.name)).status).toBe(400);
    expect((await a.http("POST", "/api/friends/request-by-name", {})).status).toBe(404);
  });

  it("can't be accepted by whoever sent it, or anyone else", async () => {
    const a = await user(), b = await user(), c = await user();
    await ask(a, b.name);
    await answer(a, b, true);
    await answer(c, a, true);
    expect([await names(a), await names(b), await names(c)]).toEqual([[], [], []]);
  });

  it("to someone who's already a friend doesn't undo the friendship", async () => {
    const a = await user(), b = await user();
    await befriend(a, b);
    await ask(a, b.name);
    await ask(b, a.name);
    expect([await names(a), await names(b)]).toEqual([[b.name], [a.name]]);
  });

  it("crossing another one makes them friends, once", async () => {
    const a = await user(), b = await user();
    await ask(a, b.name);
    await ask(b, a.name);
    expect([await names(a), await names(b)]).toEqual([[b.name], [a.name]]);
    expect(await names(a, "outgoing/")).toEqual([]);
  });

  it("shows no email address", async () => {
    const a = await user(), b = await user();
    await ask(a, b.name);
    const seen = [await a.http("GET", `/api/friends/outgoing/${a.id}`), await b.http("GET", `/api/friends/incoming/${b.id}`)];
    await answer(b, a, true);
    seen.push(await a.http("GET", `/api/friends/${a.id}`));
    expect(JSON.stringify(seen.map(r => r.body))).not.toContain("@");
  });
});

describe("ending a friendship", () => {
  it("works from either side", async () => {
    const a = await user(), b = await user();
    await befriend(a, b);
    expect((await b.http("POST", "/api/friends/unfriend", { user_id: String(b.id), friend_id: String(a.id) })).status).toBe(200);
    expect([await names(a), await names(b)]).toEqual([[], []]);
    expect((await a.http("POST", "/api/friends/unfriend", {})).status).toBe(400);
  });

  it("isn't something others can do", async () => {
    const a = await user(), b = await user(), c = await user();
    await befriend(a, b);
    await c.http("POST", "/api/friends/unfriend", { user_id: a.id, friend_id: b.id });
    expect(await names(a)).toEqual([b.name]);
  });
});

describe("blocking someone", () => {
  const block = (p: Person, body: object) => p.http("POST", "/api/friends/block", body);

  it("ends the friendship and refuses requests both ways", async () => {
    const a = await user(), b = await user();
    await befriend(a, b);
    expect((await block(a, { user_id: b.id })).status).toBe(200);
    expect([await names(a), await names(b)]).toEqual([[], []]);
    expect(await names(a, "blocked/")).toEqual([b.name]);
    expect((await ask(b, a.name)).status).toBe(403);
    expect((await ask(a, b.name)).status).toBe(409);
    expect(await names(a, "incoming/")).toEqual([]);
  });

  it("works by name, and unblocking lets requests through again", async () => {
    const a = await user(), b = await user();
    expect((await block(a, { name: b.name })).status).toBe(200);
    expect((await block(a, { name: a.name })).status).toBe(400);
    expect((await block(a, { name: "nobody at all" })).status).toBe(404);
    expect((await a.http("POST", "/api/friends/unblock", { user_id: b.id })).status).toBe(200);
    expect(await names(a, "blocked/")).toEqual([]);
    expect((await ask(b, a.name)).status).toBe(200);
  });

  it("stops them asking to join your tables", async () => {
    const a = await user(), b = await user(), c = await user();
    const t = await table(a);
    await block(a, { user_id: b.id });
    expect((await b.http("POST", `/api/session-access/${t}/request`, {})).status).toBe(403);
    expect((await c.http("POST", `/api/session-access/${t}/request`, {})).status).toBe(200);
  });

  it("is a list nobody else sees", async () => {
    const a = await user(), b = await user();
    expect((await b.http("GET", `/api/friends/blocked/${a.id}`)).status).toBe(403);
  });
});

describe("the lists", () => {
  it("are yours only", async () => {
    const a = await user(), b = await user();
    for (const path of ["", "outgoing/", "incoming/", "search/"])
      expect((await b.http("GET", `/api/friends/${path}${a.id}`)).status, path).toBe(403);
    expect((await new Person().http("GET", `/api/friends/${a.id}`)).status).toBe(401);
  });

  it("come in pages, and odd page numbers are fine", async () => {
    const a = await user();
    for (let i = 0; i < 3; i++) await befriend(a, await user());
    const page = async (q: string) => (await a.http("GET", `/api/friends/${a.id}?${q}`)).body;
    expect(await page("page=1&pageLimit=2")).toMatchObject({ currentPage: 1, totalPages: 2, totalItems: 3 });
    expect((await page("page=2&pageLimit=2")).friends).toHaveLength(1);
    expect((await page("page=0&pageLimit=x")).friends).toHaveLength(3);
  });

  it("can be searched by a piece of the name", async () => {
    const a = await user(), ann = await user("xylo"), bob = await user("xylo"), other = await user();
    await befriend(a, ann); await befriend(a, bob); await befriend(a, other);
    const found = async (q: string) =>
      ((await a.http("GET", `/api/friends/${a.id}?q=${encodeURIComponent(q)}`)).body.friends as any[]).map(f => f.display_name);
    expect((await found("XYLO")).sort()).toEqual([ann.name, bob.name].sort());
    expect(await found(ann.name.slice(2))).toEqual([ann.name]);
    expect(await found("%")).toEqual([]);                     // not a wildcard
    expect(await found("")).toHaveLength(3);
  });

  it("suggest friends to invite who aren't at that table yet", async () => {
    const a = await user(), ann = await user("zeta"), bob = await user("zeta"), stranger = await user("zeta");
    await befriend(a, ann); await befriend(bob, a);
    const t = await table(a);
    const search = async (q: string) =>
      ((await a.http("GET", `/api/friends/search/${a.id}?q=${encodeURIComponent(q)}&session_id=${t}`)).body.friends as any[]).map(f => f.display_name);
    expect((await search("zeta")).sort()).toEqual([ann.name, bob.name].sort());
    expect(await search("%")).toEqual([]);                    // not a wildcard
    await invite(a, ann, t, "player");
    expect(await search("zeta")).toEqual([bob.name]);
    expect(await search(stranger.name)).toEqual([]);
  });

  it("junk doesn't break anything", async () => {
    const a = await user();
    for (const [path, body] of [["cancel", {}], ["cancel", { friendIds: 7 }], ["respond", {}], ["respond", { requests: [null] }]] as const)
      expect((await a.http("POST", `/api/friends/${path}`, body)).status, path).toBe(400);
  });
});

describe("the other person's open profile", () => {
  it("is told when a request comes, is answered, or the friendship ends", async () => {
    const told: number[][] = [];
    const repo = { blocks: async () => false, areFriends: async () => false, answer: async () => false, request: async () => {}, end: async () => {}, block: async () => {}, unblock: async () => {} };
    const friends = createFriendService({ repo: repo as any, people: { findByName: async () => ({ id: 2 }) }, tell: ids => told.push(ids) });
    await friends.request(1, "Bea");
    await friends.respond(2, [{ fromId: 1, accept: true }]);
    await friends.end(1, 2);
    await friends.block(1, { user_id: 2 });
    expect(told).toEqual([[1, 2], [2, 1], [1, 2], [1, 2]]);
  });
});
