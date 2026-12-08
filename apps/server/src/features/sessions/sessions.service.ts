// sessions.service.ts — creating, listing, scheduling and deleting sessions.
import crypto from "crypto";
import type { Identity, SessionDetails, SessionSummary } from "@criticaltable/shared";
import { nameLine, pageOf, textOf } from "../../core/clean";
import { invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Access } from "./access";
import type { SessionRepository } from "./sessions.repository";

const NAME_MAX = 255;

export type SessionNeeds = {
  repo: SessionRepository; access: Access; live: Live;
  scheduled?(sessionId: string, at: Date | null): void;
  /** it's about to be deleted */
  leaving?(sessionId: string): Promise<void>;
};

export function createSessionService({ repo, access, live, scheduled, leaving }: SessionNeeds) {
  return {
    async create(userId: number, rawName: unknown) {
      const name = nameLine(rawName, NAME_MAX);
      if (!name) throw invalid("Give the session a name");
      const session_id = crypto.randomUUID();
      await repo.create(session_id, name, userId);
      return { session_id, name };
    },

    async list(userId: number, asked: { page?: unknown; limit?: unknown }): Promise<{ sessions: SessionSummary[]; totalPages: number; page: number }> {
      const p = pageOf(asked);
      const { total, sessions } = await repo.listFor(userId, p);
      return { sessions, totalPages: Math.ceil(total / p.limit), page: p.page };
    },

    /** Only for people who belong to it. */
    async details(sessionId: string, who: Identity, asked: { page?: unknown; limit?: unknown }): Promise<SessionDetails> {
      await access.belongs(sessionId, who);
      const session = await repo.find(sessionId);
      if (!session) throw notFound("Session not found");
      const [members, membersCount] = await Promise.all([repo.people(sessionId, pageOf(asked)), repo.countPeople(sessionId)]);
      return { ...session, members, membersCount };
    },

    async schedule(userId: number | undefined, sessionId: string, rawWhen: unknown) {
      await access.manages(sessionId, userId);
      const text = textOf(rawWhen);
      const when = text ? new Date(text) : null;
      if ((rawWhen && !text) || (when && isNaN(when.getTime()))) throw invalid("Invalid date");
      await repo.schedule(sessionId, when);                 // the moment itself: "…Z" or "+02:00" from the browser
      live.toTable(sessionId).emit("session:scheduled", { session_id: sessionId, scheduled_at: when ? when.toISOString() : null });
      scheduled?.(sessionId, when);
    },

    /** Only its owner; for anyone else nothing happens. */
    async remove(userId: number, sessionId: string) {
      const id = textOf(sessionId);
      if (await repo.ownerOf(id) !== userId) return;
      await leaving?.(id).catch(err => console.error("leaving", id, err));
      await repo.remove(id, userId);
    },
  };
}
export type SessionService = ReturnType<typeof createSessionService>;
