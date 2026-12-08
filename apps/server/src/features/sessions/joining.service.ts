// joining.service.ts — getting into a session: where you stand, asking to join, the managers' decision, invite links.
import crypto from "crypto";
import { JOIN_WANTS, LIMITS, grantableRoles, isInviteRole, isLanguage, personKey, type Identity, type InviteLink, type JoinRequest, type Role } from "@criticaltable/shared";
import { nameLine, textOf } from "../../core/clean";
import { forbidden, gone, invalid, notFound, tooMany } from "../../core/errors";
import type { Live } from "../../core/live";
import type { InviteMail } from "../accounts/accounts.service";
import type { Access } from "./access";
import type { JoiningRepository, RequestRow } from "./joining.repository";
import type { Invitation } from "./members.repository";

export type JoiningNeeds = {
  repo: JoiningRepository;
  sessions: { find(sessionId: string): Promise<{ name: string } | null> };
  members: {
    invitation(sessionId: string, userId: number): Promise<Invitation | null>;
    /** tells the table who belongs now */
    refresh(sessionId: string): Promise<void>;
  };
  people: { nameOf(userId: number): Promise<string | null>; findByEmail?(email: string): Promise<{ language: string | null } | null> };
  access: Access;
  live: Live;
  /** emailing an invite link (none: it can't be done here) */
  mail?: { sendInvite(to: string, mail: InviteMail): Promise<void> };
  /** the site's address, for the links */
  appUrl?: string;
  /** who owns a table, and whether they blocked someone: a blocked person can't ask to join */
  blocks?: { ownerOf(sessionId: string): Promise<number | null>; blocks(by: number, whom: number): Promise<boolean> };
};

const LINK = /^[\w-]{16,64}$/;
const DAYS = [1, 7, 30, 0];          // how long a link lasts; 0 = until it's turned off
const MAX_PENDING = 20;
const EMAILS_PER_HOUR = 10;          // invite emails one person may send
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PING_MS = 10_000;              // "Ask again" reaches the managers at most this often per request

type Guest = { id: string; name: string };
const stand = (r: RequestRow | null) =>
  ({ status: r?.status === "pending" || r?.status === "denied" ? r.status : "none", request_id: r?.id });

export function createJoiningService({ repo, sessions, members, people, access, live, mail, appUrl = "", blocks }: JoiningNeeds) {
  const lastPing = new Map<string, number>(), emailed = new Map<number, number[]>();

  const sessionOf = async (id: string) => {
    const s = await sessions.find(id);
    if (!s) throw notFound("Session not found");
    return s;
  };
  async function refuseBanned(sessionId: string, userId: number) {
    if ((await members.invitation(sessionId, userId))?.status === "banned")
      throw forbidden("You can't join this session", { status: "banned" });
  }
  const guestName = (raw: unknown) => {
    const name = nameLine(raw, LIMITS.guestName);
    if (name.length < 2) throw invalid("Please type a name (at least 2 characters)");
    return name;
  };
  /** The guest's own request in this session. One from another table is never reused here: it belongs to that table. */
  const guestRequest = (sessionId: string, who: Identity) =>
    who.guest ? repo.requestOfGuest(sessionId, who.guest.id) : Promise.resolve(null);

  return {
    /** Where someone stands in this session. */
    async standing(sessionId: string, who: Identity) {
      const base = { sessionName: (await sessionOf(sessionId)).name, loggedIn: !!who.userId };
      const role = await access.roleOf(sessionId, who);
      if (role) return { ...base, status: "member", role, key: personKey(who) };
      if (who.userId) {
        const inv = await members.invitation(sessionId, who.userId);
        if (inv?.status === "banned") return { ...base, status: "banned" };
        if (inv?.status === "pending") return { ...base, status: "invited", role: inv.role };
        const name = await people.nameOf(who.userId);
        return { ...base, name: name ?? undefined, ...stand(await repo.requestOfUser(sessionId, who.userId)) };
      }
      if (who.guest) return { ...base, name: who.guest.name, ...stand(await guestRequest(sessionId, who)) };
      return { ...base, status: "none" };
    },

    /** Asks to join. A guest gets an identity to keep (`guest`). */
    async ask(sessionId: string, who: Identity, rawName: unknown, rawWants?: unknown): Promise<{ status: string; request_id?: string; guest?: Guest }> {
      await sessionOf(sessionId);
      const wants = JOIN_WANTS.find(w => w === rawWants) ?? null;
      if (await access.roleOf(sessionId, who)) return { status: "member" };
      if (who.userId) await refuseBanned(sessionId, who.userId);
      if (who.userId && blocks) {
        const owner = await blocks.ownerOf(sessionId);
        if (owner && await blocks.blocks(owner, who.userId)) throw forbidden("You can't join this session");
      }
      if (await repo.countPending(sessionId) >= MAX_PENDING) throw tooMany("Too many pending requests. Try again later.");

      let id: string, name: string, guest: Guest | undefined;
      if (who.userId) {
        name = (await people.nameOf(who.userId)) ?? "";
        const old = await repo.requestOfUser(sessionId, who.userId);
        id = old?.id ?? crypto.randomUUID();
        if (old) await repo.reopenRequest(id, null, wants);
        else await repo.createRequest(id, sessionId, { userId: who.userId }, wants);
      } else {
        name = guestName(rawName);
        const old = await guestRequest(sessionId, who);
        id = old?.id ?? crypto.randomUUID();
        if (old) await repo.reopenRequest(id, name, wants);
        else await repo.createRequest(id, sessionId, { guestName: name }, wants);
        guest = { id, name };
      }

      const now = Date.now();
      if (now - (lastPing.get(id) ?? 0) >= PING_MS) {
        lastPing.set(id, now);
        live.toManagers(sessionId).emit("access:request", { request_id: id, name, guest: !!guest, wants });
      }
      return { status: "pending", request_id: id, guest };
    },

    async pending(userId: number | undefined, sessionId: string): Promise<JoinRequest[]> {
      await access.manages(sessionId, userId);
      return repo.pending(sessionId);
    },

    /** A manager's answer. Only the first one counts. `sessionId`: the table it must belong to (from the Manage window). */
    async decide(userId: number | undefined, requestId: unknown, approve: boolean, role: unknown, sessionId?: string) {
      const r = await repo.request(textOf(requestId));
      if (!r || r.status !== "pending" || (sessionId && r.sessionId !== sessionId)) return;
      const allowed = grantableRoles(await access.roleOf(r.sessionId, { userId }), !r.userId);
      if (!allowed.length) throw forbidden("Not allowed");
      const given = allowed.find(x => x === role);
      if (approve && !given) throw invalid("Invalid role");

      if (!(await repo.decide(r, approve ? given! : null))) return;
      lastPing.delete(r.id);
      live.toManagers(r.sessionId).emit("access:resolved", { request_id: r.id });
      live.toDoor(r.id).emit("access:decided", { approve });
      if (approve) await members.refresh(r.sessionId);
    },

    // ---------------------------------------------------------------- invite links
    async joinByLink(sessionId: string, who: Identity, rawToken: unknown, rawName: unknown): Promise<{ status: string; role?: Role; guest?: Guest }> {
      const token = textOf(rawToken);
      if (!LINK.test(token)) throw invalid("This invite link is not valid");
      const role = await repo.linkRole(sessionId, token);
      if (!role) throw gone("This invite link has expired or was turned off");
      if (await access.roleOf(sessionId, who)) return { status: "member" };

      let guest: Guest | undefined;
      if (who.userId) {
        await refuseBanned(sessionId, who.userId);
        await repo.joinUser(sessionId, token, who.userId, role);
      } else {
        const name = guestName(rawName);
        const old = await guestRequest(sessionId, who);
        guest = { id: old?.id ?? crypto.randomUUID(), name };
        await repo.joinGuest(sessionId, token, { ...guest, isNew: !old }, role);
      }
      live.toTable(sessionId).emit("members:changed", { session_id: sessionId });
      return { status: "member", role, guest };
    },

    async links(userId: number | undefined, sessionId: string): Promise<InviteLink[]> {
      await access.manages(sessionId, userId);
      return repo.links(sessionId);
    },

    async createLink(userId: number | undefined, sessionId: string, role: unknown, rawDays: unknown) {
      await access.manages(sessionId, userId);
      if (!isInviteRole(role as string)) throw invalid("Invalid role");
      const days = DAYS.includes(Number(rawDays)) ? Number(rawDays) : 7;
      const token = crypto.randomBytes(18).toString("base64url");   // 24 url-safe chars
      await repo.createLink({ token, sessionId, role: role as Role, by: userId!, days });
      return { session_id: sessionId, token, role: role as Role };
    },

    /** A new link, emailed to `to` in their language (their account's; else `lang`, the sender's). */
    async emailLink(userId: number | undefined, sessionId: string, role: unknown, rawDays: unknown, rawTo: unknown, lang: unknown) {
      if (!mail) throw invalid("Email isn't set up here");
      const to = textOf(rawTo).trim().slice(0, 254);
      if (!EMAIL.test(to)) throw invalid("That doesn't look like an email address");
      await access.manages(sessionId, userId);
      const now = Date.now(), recent = (emailed.get(userId!) ?? []).filter(t => now - t < 3_600_000);
      if (recent.length >= EMAILS_PER_HOUR) throw tooMany("You've sent several invites this hour; try again later");
      const link = await this.createLink(userId, sessionId, role, rawDays);
      const table = (await sessions.find(sessionId))?.name ?? "", from = (await people.nameOf(userId!)) ?? "Someone";
      const theirs = (await people.findByEmail?.(to))?.language;
      const days = DAYS.includes(Number(rawDays)) ? Number(rawDays) : 7;
      await mail.sendInvite(to, {
        from, table, role: link.role, days, lang: isLanguage(theirs) ? theirs : isLanguage(lang) ? lang : null,
        link: `${appUrl}/session.html?id=${encodeURIComponent(sessionId)}&invite=${encodeURIComponent(link.token)}`,
      });
      emailed.set(userId!, [...recent, now]);
      return link;
    },

    async revokeLink(userId: number | undefined, sessionId: string, token: unknown) {
      await access.manages(sessionId, userId);
      await repo.revokeLink(sessionId, textOf(token));
    },
  };
}
export type JoiningService = ReturnType<typeof createJoiningService>;
