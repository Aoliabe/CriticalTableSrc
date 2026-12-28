// sessions.service.ts — creating, listing, scheduling and deleting sessions.
import crypto from "crypto";
import { LIMITS, modeOf, type Identity, type SessionDetails, type SessionSummary, type TableMode } from "@criticaltable/shared";
import { nameLine, pageOf, textOf } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import { createPaces } from "../../core/pace";
import type { Access } from "./access";
import type { SessionRepository } from "./sessions.repository";

const NAME_MAX = 255;

export type SessionNeeds = {
  repo: SessionRepository; access: Access; live: Live;
  scheduled?(sessionId: string, at: Date | null): void;
  /** it's about to be deleted */
  leaving?(sessionId: string): Promise<void>;
  /** the same; what it returns is called once it's gone */
  clearing?(sessionId: string): Promise<() => Promise<void>>;
  /** a new light table: its one resource, named in the creator's language */
  lightStart?(sessionId: string, lang: string): Promise<void>;
};

export function createSessionService({ repo, access, live, scheduled, leaving, clearing, lightStart }: SessionNeeds) {
  const modes = new Map<string, TableMode>(), making = createPaces(20, 10 * 60_000);
  return {
    async create(userId: number, rawName: unknown, rawMode?: unknown, rawLang?: unknown) {
      const name = nameLine(rawName, NAME_MAX);
      if (!name) throw invalid("Give the table a name");
      if (await repo.owned(userId) >= LIMITS.tables) throw invalid(`You can have up to ${LIMITS.tables} tables`);
      making(userId);
      const session_id = crypto.randomUUID(), mode = modeOf(rawMode);
      await repo.create(session_id, name, userId, mode);
      if (mode === "light") await lightStart?.(session_id, rawLang === "pt" ? "pt" : "en");
      return { session_id, name, mode };
    },

    /** "light" or "full"; null when there's no such table. Remembered: it only ever goes light → full, here. */
    async mode(sessionId: string): Promise<TableMode | null> {
      const id = textOf(sessionId), known = modes.get(id);
      if (known) return known;
      const mode = await repo.modeOf(id);
      if (mode) modes.set(id, mode);
      return mode;
    },

    /** Only its owner turns a light table full; there's no way back. Everyone at the table hears it. */
    async makeFull(userId: number, sessionId: string) {
      const id = textOf(sessionId), owner = await repo.ownerOf(id);
      if (owner === null) throw notFound("Table not found");
      if (owner !== userId) throw forbidden("Only the owner can change the mode");
      if (await repo.modeOf(id) === "full") return;
      await repo.makeFull(id);
      modes.set(id, "full");
      live.toTable(id).emit("session:mode", { session_id: id, mode: "full" });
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
      if (!session) throw notFound("Table not found");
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
      const cleared = await clearing?.(id);
      await repo.remove(id, userId);
      await cleared?.();
    },
  };
}
export type SessionService = ReturnType<typeof createSessionService>;
