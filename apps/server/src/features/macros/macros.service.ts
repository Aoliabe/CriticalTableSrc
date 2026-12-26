// macros.service.ts — the macros at a table: a person's own, which only they see, change and use, and the table's, which everyone who
// plays uses and those who run it change. What a line does is checked when it's sent, like anything typed in the chat.
import { MACROS, cleanSystemMacros, personKey, plays, runsTable, someKinds, type Identity, type Macro, type MacroDraft } from "@criticaltable/shared";
import { idOf, nameLine, oneLine } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Access } from "../sessions/access";
import type { MacroRepository } from "./macros.repository";

export type MacroNeeds = { repo: MacroRepository; access: Access; live: Live };
const NOT_YOURS = "Only those who run the table change shared macros";

function draftIn(raw: Record<string, unknown>): MacroDraft {
  const name = nameLine(raw.name, MACROS.name), given = Array.isArray(raw.lines) ? raw.lines : [];
  if (given.length > MACROS.lines) throw invalid(`A macro has up to ${MACROS.lines} lines`);
  if (given.some(l => typeof l === "string" && l.trim().length > MACROS.line)) throw invalid(`Keep each line under ${MACROS.line} characters`);
  const lines = given.map(l => (typeof l === "string" ? oneLine(l, MACROS.line) : "")).filter(Boolean);
  if (!name) throw invalid("Give the macro a name");
  if (!lines.length) throw invalid("Write at least one line");
  const color = typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color.toLowerCase() : null;
  const shared = raw.shared === true, kinds = shared ? someKinds(raw.for) : undefined;
  return { name, icon: nameLine(raw.icon, MACROS.icon), color, lines, ...(shared ? { shared } : {}), ...(kinds ? { for: kinds } : {}) };
}

export function createMacroService({ repo, access, live }: MacroNeeds) {
  /** Spectators have none: they don't roll. */
  async function seat(sessionId: string, who: Identity) {
    const role = await access.belongs(sessionId, who);
    if (!plays(role)) throw forbidden("Spectators only read");
    return { sessionId, me: personKey(who), runs: runsTable(role) };
  }
  type Seat = Awaited<ReturnType<typeof seat>>;
  /** Their own, then the table's. */
  const all = async ({ sessionId, me }: Seat) => [...await repo.list(sessionId, me), ...await repo.sharedFor(sessionId, me)];
  /** The one they ask to change: their own, or the table's when they run it. */
  async function changeable(s: Seat, rawId: unknown): Promise<Macro> {
    const id = idOf(rawId), m = id ? (await all(s)).find(x => x.id === id) : undefined;
    if (!m) throw notFound("That macro is gone");
    if (m.shared && !s.runs) throw forbidden(NOT_YOURS);
    return m;
  }
  async function room(s: Seat, shared: boolean) {
    if ((await repo.list(s.sessionId, shared ? null : s.me)).length >= (shared ? MACROS.shared : MACROS.each)) throw invalid("That's a lot of macros: delete some first");
  }
  const tell = (s: Seat) => live.toTable(s.sessionId).emit("macros:changed");

  // every change answers with the whole list, as it is now
  return {
    async list(sessionId: string, who: Identity): Promise<Macro[]> { return all(await seat(sessionId, who)); },

    async add(sessionId: string, who: Identity, raw: Record<string, unknown>): Promise<Macro[]> {
      const s = await seat(sessionId, who), draft = draftIn(raw);
      if (draft.shared && !s.runs) throw forbidden(NOT_YOURS);
      await room(s, !!draft.shared);
      await repo.add(sessionId, s.me, draft);
      if (draft.shared) tell(s);
      return all(s);
    },

    /** Shares a system file's with the table: only those whose name it doesn't have, while there's room. */
    async fromSystem(sessionId: string, who: Identity, raw: unknown): Promise<Macro[]> {
      const s = await seat(sessionId, who);
      if (!s.runs) throw forbidden(NOT_YOURS);
      const have = await repo.list(sessionId, null), names = new Set(have.map(m => m.name.toLowerCase()));
      const missing = cleanSystemMacros(raw).filter(m => !names.has(m.name.toLowerCase())).slice(0, Math.max(0, MACROS.shared - have.length));
      for (const m of missing) await repo.add(sessionId, s.me, { ...m, shared: true });
      if (missing.length) tell(s);
      return all(s);
    },

    /** For them alone: the others keep it in their bars. */
    async hide(sessionId: string, who: Identity, rawId: unknown, hidden: boolean): Promise<Macro[]> {
      const s = await seat(sessionId, who), id = idOf(rawId);
      if (!id || !(await repo.list(sessionId, null)).some(m => m.id === id)) throw notFound("That macro is gone");
      await repo.hide(id, s.me, hidden);
      return all(s);
    },

    /** Sharing one gives it to the table; no longer sharing it makes it the own of whoever did that. */
    async change(sessionId: string, who: Identity, rawId: unknown, raw: Record<string, unknown>): Promise<Macro[]> {
      const s = await seat(sessionId, who), was = await changeable(s, rawId), draft = draftIn(raw), moves = !!draft.shared !== !!was.shared;
      if (draft.shared && !s.runs) throw forbidden(NOT_YOURS);
      if (moves) await room(s, !!draft.shared);
      await repo.change(sessionId, was.id, draft);
      if (moves) await repo.move(sessionId, was.id, s.me, !!draft.shared);
      if (draft.shared || was.shared) tell(s);
      return all(s);
    },

    /** `ids` first, in that order; any it doesn't name keep theirs, after. Their own and the table's are each put in order apart. */
    async order(sessionId: string, who: Identity, raw: unknown): Promise<Macro[]> {
      const s = await seat(sessionId, who), have = await all(s);
      const asked = [...new Set((Array.isArray(raw) ? raw.slice(0, MACROS.each + MACROS.shared) : []).map(idOf))];
      for (const shared of s.runs ? [false, true] : [false]) {
        const ids = have.filter(m => !!m.shared === shared).map(m => m.id), first = asked.filter((id): id is number => id !== null && ids.includes(id));
        if (!first.length) continue;
        await repo.order(sessionId, [...first, ...ids.filter(id => !first.includes(id))]);
        if (shared) tell(s);
      }
      return all(s);
    },

    async remove(sessionId: string, who: Identity, rawId: unknown): Promise<Macro[]> {
      const s = await seat(sessionId, who), m = await changeable(s, rawId);
      await repo.remove(sessionId, m.id);
      if (m.shared) tell(s);
      return all(s);
    },
  };
}
export type MacroService = ReturnType<typeof createMacroService>;
