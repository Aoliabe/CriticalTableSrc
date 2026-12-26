// macros.service.ts — a person's macros at a table: only they see, change and use them. What a line does is checked when it's
// sent, like anything typed in the chat.
import { MACROS, personKey, plays, type Identity, type Macro, type MacroDraft } from "@criticaltable/shared";
import { idOf, nameLine, oneLine } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Access } from "../sessions/access";
import type { MacroRepository } from "./macros.repository";

export type MacroNeeds = { repo: MacroRepository; access: Access };

function draftIn(raw: Record<string, unknown>): MacroDraft {
  const name = nameLine(raw.name, MACROS.name), given = Array.isArray(raw.lines) ? raw.lines : [];
  if (given.length > MACROS.lines) throw invalid(`A macro has up to ${MACROS.lines} lines`);
  if (given.some(l => typeof l === "string" && l.trim().length > MACROS.line)) throw invalid(`Keep each line under ${MACROS.line} characters`);
  const lines = given.map(l => (typeof l === "string" ? oneLine(l, MACROS.line) : "")).filter(Boolean);
  if (!name) throw invalid("Give the macro a name");
  if (!lines.length) throw invalid("Write at least one line");
  const color = typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color.toLowerCase() : null;
  return { name, icon: nameLine(raw.icon, MACROS.icon), color, lines };
}

export function createMacroService({ repo, access }: MacroNeeds) {
  /** Whose macros these are. Spectators have none: they don't roll. */
  async function owner(sessionId: string, who: Identity) {
    if (!plays(await access.belongs(sessionId, who))) throw forbidden("Spectators only read");
    return personKey(who);
  }
  async function theirs(sessionId: string, me: string, rawId: unknown) {
    const id = idOf(rawId);
    if (!id || !(await repo.list(sessionId, me)).some(m => m.id === id)) throw notFound("That macro is gone");
    return id;
  }

  // every change answers with the whole list, as it is now
  return {
    async list(sessionId: string, who: Identity): Promise<Macro[]> { return repo.list(sessionId, await owner(sessionId, who)); },

    async add(sessionId: string, who: Identity, raw: Record<string, unknown>): Promise<Macro[]> {
      const me = await owner(sessionId, who), draft = draftIn(raw);
      if ((await repo.list(sessionId, me)).length >= MACROS.each) throw invalid("That's a lot of macros: delete some first");
      await repo.add(sessionId, me, draft);
      return repo.list(sessionId, me);
    },

    async change(sessionId: string, who: Identity, rawId: unknown, raw: Record<string, unknown>): Promise<Macro[]> {
      const me = await owner(sessionId, who), id = await theirs(sessionId, me, rawId);
      await repo.change(sessionId, me, id, draftIn(raw));
      return repo.list(sessionId, me);
    },

    /** `ids` first, in that order; any it doesn't name keep theirs, after. */
    async order(sessionId: string, who: Identity, raw: unknown): Promise<Macro[]> {
      const me = await owner(sessionId, who), have = (await repo.list(sessionId, me)).map(m => m.id);
      const asked = [...new Set((Array.isArray(raw) ? raw.slice(0, MACROS.each) : []).map(idOf))].filter((id): id is number => id !== null && have.includes(id));
      await repo.order(sessionId, me, [...asked, ...have.filter(id => !asked.includes(id))]);
      return repo.list(sessionId, me);
    },

    async remove(sessionId: string, who: Identity, rawId: unknown): Promise<Macro[]> {
      const me = await owner(sessionId, who);
      await repo.remove(sessionId, me, await theirs(sessionId, me, rawId));
      return repo.list(sessionId, me);
    },
  };
}
export type MacroService = ReturnType<typeof createMacroService>;
