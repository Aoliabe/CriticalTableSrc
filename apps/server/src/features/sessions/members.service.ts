// members.service.ts — inviting people, their roles, removing and banning. Who may do what is in the shared rules.
import { grantableRoles, isInviteRole, mayChange, mayRemove, type Identity, type Member, type Role } from "@criticaltable/shared";
import { idOf, textOf } from "../../core/clean";
import { conflict, forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Access } from "./access";
import type { MemberRepository } from "./members.repository";

export type MemberNeeds = {
  repo: MemberRepository;
  sessions: { ownerOf(sessionId: string): Promise<number | null> };
  people: { findByName(displayName: string): Promise<{ id: number } | null> };
  access: Access;
  live: Live;
};

/** A person key, taken apart. */
type Person = { userId: number } | { guestId: string };
function personOf(key: unknown): Person {
  const m = /^([ug]):([\w-]{1,40})$/.exec(textOf(key));
  const userId = m?.[1] === "u" ? idOf(m[2]) : null;
  if (!m || (m[1] === "u" && !userId)) throw forbidden("Not allowed");
  return userId ? { userId } : { guestId: m[2]! };
}
const identityOf = (p: Person): Identity => ("userId" in p ? { userId: p.userId } : { guest: { id: p.guestId, name: "" } });

export function createMemberService({ repo, sessions, people, access, live }: MemberNeeds) {
  /** Everyone at the table gets the new list. */
  const refresh = async (sessionId: string) =>
    live.toTable(sessionId).emit("members:data", { members: await repo.list(sessionId) });

  return {
    refresh,

    /** Everyone in the session sees the same list; only managers get controls. */
    async list(sessionId: string, who: Identity): Promise<Member[]> {
      await access.belongs(sessionId, who);
      return repo.list(sessionId);
    },

    // ---------------------------------------------------------------- invitations
    async invite(userId: number | undefined, sessionId: string, rawName: unknown, role: unknown) {
      const name = textOf(rawName).trim();
      if (!textOf(sessionId) || !name) throw invalid("Missing session or user name");
      if (!isInviteRole(role as string)) throw invalid("Invalid role");
      await access.manages(sessionId, userId);

      const target = await people.findByName(name);
      if (!target) throw notFound("User name not found");
      if (await sessions.ownerOf(sessionId) === target.id) throw conflict("That user owns this session");
      switch ((await repo.invitation(sessionId, target.id))?.status) {
        case "accepted": throw conflict("Already a member");
        case "pending": throw conflict("Already invited");
        case "banned": throw conflict("This user is banned. Remove them in the list first to allow a new invite.");
      }
      await repo.invite(sessionId, target.id, role as Role);
    },

    async acceptInvitation(userId: number, sessionId: string) {
      if (await repo.acceptInvitation(textOf(sessionId), userId))
        live.toTable(sessionId).emit("members:changed", { session_id: sessionId });
    },

    /** Refuses an invitation, or leaves: at once, also in a window that's still open at the table. */
    async leave(userId: number, sessionId: string) {
      if (!(await repo.leave(textOf(sessionId), userId))) return;
      await live.setRole(sessionId, `u:${userId}`, null);
      live.toTable(sessionId).emit("members:changed", { session_id: sessionId });
    },

    // ---------------------------------------------------------------- roles
    async setRole(userId: number | undefined, sessionId: string, key: unknown, role: Role) {
      const target = personOf(key);
      const my = await access.roleOf(sessionId, { userId });
      const theirs = await access.roleOf(sessionId, identityOf(target));
      const guest = "guestId" in target;
      if (!mayChange(my, theirs, role) || !grantableRoles(my, guest).includes(role)) throw forbidden("Not allowed");
      if (guest) await repo.setGuestRole(sessionId, target.guestId, role);
      else await repo.setUserRole(sessionId, target.userId, role);
      await live.setRole(sessionId, textOf(key), role);
      await refresh(sessionId);
    },

    /** The owner makes a member the owner, and stays as admin. */
    async handOver(userId: number | undefined, sessionId: string, rawTarget: unknown) {
      const target = idOf(rawTarget);
      const my = await access.roleOf(sessionId, { userId });
      const theirs = target ? await access.roleOf(sessionId, { userId: target }) : null;
      if (!target || my !== "owner" || !theirs || theirs === "owner" || !(await repo.transfer(sessionId, userId!, target)))
        throw forbidden("Not allowed");
      await live.setRole(sessionId, `u:${target}`, "owner");
      await live.setRole(sessionId, `u:${userId}`, "admin");
      await refresh(sessionId);
    },

    // ---------------------------------------------------------------- putting people out
    /** Takes an account off the list; they may be invited again (this also lifts a ban). */
    async remove(userId: number | undefined, sessionId: string, rawTarget: unknown) {
      const target = idOf(rawTarget);
      if (!target) throw forbidden("Not allowed");
      const my = await access.roleOf(sessionId, { userId });
      if (!mayRemove(my, await access.roleOf(sessionId, { userId: target }))) throw forbidden("Not allowed");
      await repo.remove(sessionId, target);
      await live.setRole(sessionId, `u:${target}`, null);
      live.toTable(sessionId).emit("members:changed", { session_id: sessionId });
    },

    /** Accounts are banned; guests have no stable identity, so they are only put out. */
    async ban(userId: number | undefined, sessionId: string, key: unknown) {
      const target = personOf(key);
      const my = await access.roleOf(sessionId, { userId });
      if (!mayChange(my, await access.roleOf(sessionId, identityOf(target)))) throw forbidden("Not allowed");
      if ("guestId" in target) await repo.removeGuest(sessionId, target.guestId);
      else await repo.banUser(sessionId, target.userId);
      await live.setRole(sessionId, textOf(key), null);
      await refresh(sessionId);
    },
  };
}
export type MemberService = ReturnType<typeof createMemberService>;
