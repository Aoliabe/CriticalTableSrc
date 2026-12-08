// Who belongs to a table, with which role, and who may change that.
import { describe, expect, it } from "vitest";
import { mayChange } from "@criticaltable/shared";
import { Person, guest, invite, member, pause, query, table, until, useServer, user } from "./support/server";

useServer();

const membersOf = async (p: Person, sessionId: string) =>
  (await p.ask("members:list", { session_id: sessionId }, "members:data")).members as { k: string; role: string; guest: number }[];
const roleIn = async (viewer: Person, sessionId: string, who: Person) =>
  (await membersOf(viewer, sessionId)).filter(m => m.k === `u:${who.id}`).map(m => m.role);
const setRole = (by: Person, sessionId: string, who: Person, role: string) =>
  by.socket.emit("members:setRole", { session_id: sessionId, key: `u:${who.id}`, role });
const changeRole = (by: Person, sessionId: string, who: Person, role: string) =>
  by.attempt("session:changeRole", { session_id: sessionId, user_id: who.id, role });
const linkFor = async (owner: Person, sessionId: string) =>
  (await owner.ask("invite:create", { session_id: sessionId, role: "player", days: 7 }, "invite:created")).token as string;

describe("the rule (mayChange)", () => {
  const roles = ["owner", "admin", "master", "player", "spectator"];
  it("nobody changes the owner", () => {
    for (const my of roles) expect(mayChange(my, "owner", "player")).toBe(false);
  });
  it("the owner changes everyone else to anything but owner", () => {
    for (const target of roles.slice(1)) {
      for (const next of roles.slice(1)) expect(mayChange("owner", target, next)).toBe(true);
      expect(mayChange("owner", target, "owner")).toBe(false);
    }
  });
  it("an admin changes master, player and spectator, and makes no admins", () => {
    for (const target of ["master", "player", "spectator"]) {
      expect(mayChange("admin", target, "master")).toBe(true);
      expect(mayChange("admin", target, "admin")).toBe(false);
    }
    expect(mayChange("admin", "admin", "player")).toBe(false);
  });
  it("everyone else changes nobody", () => {
    for (const my of ["master", "player", "spectator", null])
      for (const target of roles) expect(mayChange(my, target, "player")).toBe(false);
  });
});

describe("getting in", () => {
  it("whoever creates a table owns it; strangers stay outside", async () => {
    const owner = await user(), stranger = await user();
    const t = await table(owner);
    expect(await owner.access(t)).toMatchObject({ status: "member", role: "owner" });
    expect(await stranger.access(t)).toMatchObject({ status: "none" });
    await stranger.ask("room:join", { session_id: t }, "room:denied");
    expect(stranger.isIn(t)).toBe(false);
  });

  it("an invitation gives its role once accepted, not before", async () => {
    const owner = await user(), p = await user();
    const t = await table(owner);
    await owner.attempt("session:invite", { session_id: t, display_name: p.name, role: "master" });
    expect(await p.access(t)).toMatchObject({ status: "invited", role: "master" });
    await p.ask("session:answerInvite", { session_id: t, reply: "accept" }, "session:answerInvite:success");
    expect(await p.access(t)).toMatchObject({ status: "member", role: "master" });
  });

  it("nobody can accept an invitation that doesn't exist", async () => {
    const owner = await user(), p = await user();
    const t = await table(owner);
    await p.ask("session:answerInvite", { session_id: t, reply: "accept" }, "session:answerInvite:success");
    expect(await p.access(t)).toMatchObject({ status: "none" });
  });

  it("only the owner and admins invite, and never as admin or owner", async () => {
    const owner = await user(), friend = await user();
    const t = await table(owner);
    const ask = (by: Person, role: string) => by.attempt("session:invite", { session_id: t, display_name: friend.name, role });
    for (const role of ["master", "player", "spectator"])
      expect(await ask(await member(owner, t, role), "player")).toMatchObject({ ok: false, error: "Not allowed" });
    for (const role of ["admin", "owner"]) expect(await ask(owner, role)).toMatchObject({ ok: false, error: "Invalid role" });
    expect(await ask(await member(owner, t, "admin"), "player")).toEqual({ ok: true });
  });

  it("an invite link lets a guest in with its role, until it's turned off", async () => {
    const owner = await user();
    const t = await table(owner);
    const g = await guest(owner, t, "spectator", "Gwen");
    expect(await g.access(t)).toMatchObject({ status: "member", role: "spectator" });

    const token = await linkFor(owner, t);
    owner.socket.emit("invite:revoke", { session_id: t, token });
    await until(async () => (await query("SELECT 1 FROM session_invite_links WHERE token = ? AND revoked = 1", [token])).length,
      "the link to be turned off");
    const late = await new Person().http("POST", `/api/session-access/${t}/join-by-link`, { token, name: "Late" });
    expect(late.status).toBe(410);
  });

  it("asking to join: a manager decides, and gives only the roles they may give", async () => {
    const owner = await user();
    const t = await table(owner);
    const admin = await member(owner, t, "admin");
    const p = await user(), g = new Person();
    const asked = async (who: Person, name?: string) =>
      (await who.http("POST", `/api/session-access/${t}/request`, { name })).body.request_id as string;
    const decide = (by: Person, request_id: string, role: string) =>
      by.socket.emit("access:decide", { request_id, approve: true, role });

    const request = await asked(p);
    expect(await p.access(t)).toMatchObject({ status: "pending" });
    const refused = admin.next("access:error");
    decide(admin, request, "admin");                       // only the owner makes admins…
    expect(await refused).toEqual({ message: "Invalid role" });
    decide(owner, request, "admin");
    await until(async () => (await p.access(t)).role === "admin", "the new admin");

    const guestRequest = await asked(g, "Gus");
    const refusedGuest = owner.next("access:error");
    decide(owner, guestRequest, "admin");                  // …and never of a guest
    expect(await refusedGuest).toEqual({ message: "Invalid role" });
    decide(admin, guestRequest, "spectator");
    await until(async () => (await g.access(t)).role === "spectator", "the guest to be let in");
  });

  it("a link of one table doesn't open another", async () => {
    const owner = await user();
    const [a, b] = [await table(owner), await table(owner)];
    const token = await linkFor(owner, a);
    expect((await new Person().http("POST", `/api/session-access/${b}/join-by-link`, { token, name: "Lost" })).status).toBe(410);
  });

  it("a guest's place at one table isn't touched by a link of another", async () => {
    const owner = await user(), other = await user();
    const [t, theirs] = [await table(owner), await table(other)];
    const g = await guest(owner, t, "spectator");
    expect((await g.access(t)).key).toBe((await membersOf(owner, t)).find(m => m.guest)!.k);     // who they are, to the page
    expect((await owner.access(t)).key).toBe(`u:${owner.id}`);
    owner.socket.emit("members:ban", { session_id: t, key: (await membersOf(owner, t)).find(m => m.guest)!.k });
    await until(async () => (await g.access(t)).status === "denied", "the guest to be out");
    // a link of someone else's table, opened with the same guest cookie
    const { token } = await other.ask("invite:create", { session_id: theirs, role: "master", days: 7 }, "invite:created");
    const copy = new Person();
    for (const [k, v] of g.cookies) copy.cookies.set(k, v);
    expect((await copy.http("POST", `/api/session-access/${theirs}/join-by-link`, { token, name: "Gina" })).status).toBe(200);
    expect(await copy.access(theirs)).toMatchObject({ status: "member", role: "master" });
    expect(await g.access(t)).toMatchObject({ status: "denied" });
    expect((await membersOf(owner, t)).filter(m => m.guest)).toEqual([]);
  });

  it("players can't make invite links", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await member(owner, t, "player");
    await p.ask("invite:create", { session_id: t, role: "master", days: 7 }, "invite:error");
  });
});

describe("changing roles", () => {
  it("takes effect at once for someone at the table", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await (await member(owner, t, "player")).enter(t);
    const told = p.next("role:changed");
    setRole(owner, t, p, "master");
    expect(await told).toEqual({ role: "master" });
    expect(p.liveRole()).toBe("master");
    expect(await p.access(t)).toMatchObject({ role: "master" });
  });

  it("an admin can't promote to admin, and a player can't change anyone", async () => {
    const owner = await user();
    const t = await table(owner);
    const [admin, player, other] = [await member(owner, t, "admin"), await member(owner, t, "player"), await member(owner, t, "player")];
    for (const [by, role] of [[admin, "admin"], [admin, "owner"], [player, "master"], [other, "master"]] as const) {
      const refused = by.next("members:error");
      setRole(by, t, player, role);
      expect(await refused).toEqual({ message: "Not allowed" });
      expect((await changeRole(by, t, player, role)).ok).toBe(false);
    }
    expect(await player.access(t)).toMatchObject({ role: "player" });
  });

  it("a ban throws them out at once and keeps them out", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await (await member(owner, t, "player")).enter(t);
    const out = p.next("access:revoked");
    owner.socket.emit("members:ban", { session_id: t, key: `u:${p.id}` });
    await out;
    expect(p.isIn(t)).toBe(false);
    expect(await p.access(t)).toMatchObject({ status: "banned" });
    const byLink = await p.http("POST", `/api/session-access/${t}/join-by-link`, { token: await linkFor(owner, t) });
    expect(byLink.status).toBe(403);
    expect((await p.http("POST", `/api/session-access/${t}/request`)).status).toBe(403);
  });

  it("leaving takes effect at once in a window still open at the table", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await member(owner, t, "player");
    await owner.enter(t); await p.enter(t);
    const out = p.next("access:revoked"), seen = owner.next("members:changed");
    await p.ask("session:answerInvite", { session_id: t, reply: "refuse" }, "session:answerInvite:success");
    await out; await seen;
    expect(p.isIn(t)).toBe(false);
  });

  it("leaving works, and refusing an invitation too", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await member(owner, t, "player"), invited = await user();
    await owner.attempt("session:invite", { session_id: t, display_name: invited.name, role: "player" });
    for (const who of [p, invited]) {
      await who.ask("session:answerInvite", { session_id: t, reply: "refuse" }, "session:answerInvite:success");
      expect(await who.access(t)).toMatchObject({ status: "none" });
    }
  });

  it("a banned person can't lift their own ban", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await (await member(owner, t, "player")).enter(t);
    const out = p.next("access:revoked");
    owner.socket.emit("members:ban", { session_id: t, key: `u:${p.id}` });
    await out;
    for (const reply of ["refuse", "accept"]) {
      await p.ask("session:answerInvite", { session_id: t, reply }, "session:answerInvite:success");
      expect(await p.access(t)).toMatchObject({ status: "banned" });
    }
  });
});

describe("removing a member (profile page)", () => {
  const remove = (by: Person, t: string, who: Person) =>
    by.attempt("session:removeMember", { session_id: t, user_id: who.id }, "session:changeRole");

  it("takes them off the table at once, even while they're in it", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await (await member(owner, t, "player")).enter(t);
    const out = p.next("access:revoked");
    expect(await remove(owner, t, p)).toEqual({ ok: true });
    expect(await out).toEqual({ session_id: t });
    expect(p.isIn(t)).toBe(false);
    expect(p.liveRole()).toBeUndefined();
    expect(await p.access(t)).toMatchObject({ status: "none" });
  });

  it("the people at the table see the new member list", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await member(owner, t, "player");
    await owner.enter(t);
    const news = owner.next("members:changed");      // browsers answer this by asking for the list again
    await remove(owner, t, p);
    expect(await news).toEqual({ session_id: t });
    expect((await membersOf(owner, t)).map(m => m.k)).toEqual([`u:${owner.id}`]);
  });

  it("only the owner and admins, and admins not each other or the owner", async () => {
    const owner = await user();
    const t = await table(owner);
    const [admin, admin2, player] = [await member(owner, t, "admin"), await member(owner, t, "admin"), await member(owner, t, "player")];
    expect((await remove(player, t, admin)).ok).toBe(false);
    expect((await remove(admin, t, admin2)).ok).toBe(false);
    expect((await remove(admin, t, owner)).ok).toBe(false);
    expect((await remove(admin, t, player)).ok).toBe(true);
  });

  it("removing a banned person lifts the ban", async () => {
    const owner = await user();
    const t = await table(owner);
    const p = await (await member(owner, t, "player")).enter(t);
    const out = p.next("access:revoked");
    owner.socket.emit("members:ban", { session_id: t, key: `u:${p.id}` });
    await out;
    await remove(owner, t, p);
    await invite(owner, p, t, "player");
    expect(await p.access(t)).toMatchObject({ status: "member" });
  });
});

describe("handing the table over", () => {
  it("makes the other the owner, and the old owner stays as admin", async () => {
    const owner = await user();
    const t = await table(owner);
    const heir = await member(owner, t, "player");
    expect(await changeRole(owner, t, heir, "owner")).toEqual({ ok: true });
    expect(await heir.access(t)).toMatchObject({ status: "member", role: "owner" });
    expect(await owner.access(t)).toMatchObject({ status: "member", role: "admin" });
  });

  it("lists each of them once", async () => {
    const owner = await user();
    const t = await table(owner);
    const heir = await member(owner, t, "player");
    await changeRole(owner, t, heir, "owner");
    expect(await roleIn(heir, t, heir)).toEqual(["owner"]);
    expect(await roleIn(heir, t, owner)).toEqual(["admin"]);
    const details = await heir.ask("session:get_details", { session_id: t }, "session:details");
    expect(details.members.map((m: any) => [m.user_id, m.role]).sort()).toEqual([[owner.id, "admin"], [heir.id, "owner"]].sort());
  });

  it("takes effect at once for both at the table", async () => {
    const owner = await user();
    const t = await table(owner);
    const heir = await member(owner, t, "player");
    await owner.enter(t);
    await heir.enter(t);
    const told = [heir.next("role:changed"), owner.next("role:changed")];
    await changeRole(owner, t, heir, "owner");
    expect(await Promise.all(told)).toEqual([{ role: "owner" }, { role: "admin" }]);
    expect([heir.liveRole(), owner.liveRole()]).toEqual(["owner", "admin"]);
  });

  it("can be handed back", async () => {
    const owner = await user();
    const t = await table(owner);
    const heir = await member(owner, t, "player");
    await changeRole(owner, t, heir, "owner");
    expect(await changeRole(heir, t, owner, "owner")).toEqual({ ok: true });
    expect(await owner.access(t)).toMatchObject({ role: "owner" });
    expect(await heir.access(t)).toMatchObject({ role: "admin" });
    expect(await roleIn(owner, t, heir)).toEqual(["admin"]);
  });

  it("only by the owner, and only to a member", async () => {
    const owner = await user(), stranger = await user();
    const t = await table(owner);
    const admin = await member(owner, t, "admin");
    expect((await changeRole(admin, t, admin, "owner")).ok).toBe(false);
    expect((await changeRole(stranger, t, stranger, "owner")).ok).toBe(false);
    expect((await changeRole(owner, t, stranger, "owner")).ok).toBe(false);
    expect(await owner.access(t)).toMatchObject({ role: "owner" });
  });

  it("a half-finished handover is undone", async () => {
    const owner = await user();
    const t = await table(owner);
    const heir = await member(owner, t, "player");
    // make the last step fail, the way a database problem would
    await query(`CREATE TRIGGER refuse_handover BEFORE UPDATE ON sessions FOR EACH ROW
                 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test failure'`);
    try { expect((await changeRole(owner, t, heir, "owner")).ok).toBe(false); }
    finally { await query("DROP TRIGGER refuse_handover"); }
    expect(await owner.access(t)).toMatchObject({ role: "owner" });
    expect(await heir.access(t)).toMatchObject({ role: "player" });
    expect(await roleIn(owner, t, owner)).toEqual(["owner"]);
  });
});

describe("what only managers do", () => {
  it("scheduling: refused for a master, shown live when an admin does it", async () => {
    const owner = await user();
    const t = await table(owner);
    const [admin, master] = [await member(owner, t, "admin"), await member(owner, t, "master")];
    await master.enter(t);
    const at = "2030-01-02T20:00";
    expect((await master.attempt("session:schedule", { session_id: t, scheduled_at: at })).ok).toBe(false);
    const shown = master.next("session:scheduled");
    expect((await admin.attempt("session:schedule", { session_id: t, scheduled_at: at })).ok).toBe(true);
    expect(await shown).toEqual({ session_id: t, scheduled_at: new Date(at).toISOString() });
    // from a browser in another time zone: kept as that very moment, whatever the server's zone
    expect((await admin.attempt("session:schedule", { session_id: t, scheduled_at: "2030-01-02T20:00:00+09:00" })).ok).toBe(true);
    const [row] = await query("SELECT scheduled_at FROM sessions WHERE session_id = ?", [t]);
    expect(new Date(row.scheduled_at).toISOString()).toBe("2030-01-02T11:00:00.000Z");
  });

  it("only the owner deletes the table", async () => {
    const owner = await user();
    const t = await table(owner);
    const admin = await member(owner, t, "admin");
    const exists = async () => (await query("SELECT 1 FROM sessions WHERE session_id = ?", [t])).length > 0;
    admin.socket.emit("session:delete", { session_id: t });
    await pause();
    expect(await exists()).toBe(true);
    owner.socket.emit("session:delete", { session_id: t });
    await until(async () => !(await exists()), "the table to be deleted");
  });

  it("a stranger reads no details or members", async () => {
    const owner = await user(), stranger = await user();
    const t = await table(owner);
    const seen = stranger.listen("members:data");
    await stranger.ask("session:get_details", { session_id: t }, "session:details:error");
    stranger.socket.emit("members:list", { session_id: t });
    await pause();
    expect(seen).toEqual([]);
  });
});
