// What people write in the chat beyond plain words: names after an "@", and "/r initiative:@Nortella+8" or
// "/r effect:@goblin:blind:1". The chat suggests with the same rules the backend reads them by.
import type { Mention } from "./chat";
import { unseen } from "./roles";
import type { Token } from "./tokens";

export type Command = { kind: "initiative" | "effect"; /** what comes after it */ rest: string };

/** `text` without its "/r ". Null: it's dice. */
export function readCommand(text: string): Command | null {
  const m = /^\s*(initiative|init|effect)(?![\p{L}\p{N}])\s*:?\s*/iu.exec(text);
  return m && { kind: m[1]!.toLowerCase() === "effect" ? "effect" : "initiative", rest: text.slice(m[0].length).trim() };
}

/** The roll behind "+8" (the main dice, plus 8), "2d6+1", or "15" (no dice: the value itself). */
export function initiativeRoll(text: string, main = "1d20"): string {
  const t = text.trim().replace(/^:\s*/, "");
  return !t ? main : /^[+-]/.test(t) ? main + t : t;
}

// ------------------------------------------------------------------ names after an "@"
/**
 * A token, and what it's called: its name, numbered when several share it ("Goblin#2"). Hidden ones come last, so the others
 * have the same number for everyone.
 */
export type Handle = { id: string; name: string; handle: string };

export function handlesOf(tokens: Pick<Token, "id" | "name" | "hidden" | "fogged">[]): Handle[] {
  const named = tokens.filter(t => t.name.trim()).sort((a, b) => Number(unseen(a)) - Number(unseen(b)));
  const same = (t: { name: string }) => t.name.trim().toLowerCase();
  const count = new Map<string, number>(), seen = new Map<string, number>();
  for (const t of named) count.set(same(t), (count.get(same(t)) ?? 0) + 1);
  return named.map(t => {
    const name = t.name.trim(), n = (seen.get(same(t)) ?? 0) + 1;
    seen.set(same(t), n);
    return { id: t.id, name, handle: count.get(same(t))! > 1 ? `${name}#${n}` : name };
  });
}

/** Whether `text` starts with that whole name ("Gob" isn't in "Goblin"). */
const startsWith = (text: string, name: string) =>
  text.slice(0, name.length).toLowerCase() === name.toLowerCase() && !/^[\p{L}\p{N}#]/u.test(text.slice(name.length));

const longest = <T>(list: T[], text: string, nameOf: (x: T) => string): T | undefined =>
  list.filter(x => nameOf(x) && startsWith(text, nameOf(x))).sort((a, b) => nameOf(b).length - nameOf(a).length)[0];

/** Who a command talks about ("@" or not), and what's written after the name. */
export function readName(text: string, handles: Handle[]): { who: Handle[]; rest: string } {
  const t = text.replace(/^@\s*/, "");
  const one = longest(handles, t, h => h.handle);
  if (one) return { who: [one], rest: t.slice(one.handle.length) };
  const name = longest(handles, t, h => h.name)?.name;
  return name === undefined ? { who: [], rest: t }
    : { who: handles.filter(h => h.name.toLowerCase() === name.toLowerCase()), rest: t.slice(name.length) };
}

/** Everyone who's mentioned in `text`, once. */
export function mentionsIn(text: string, people: Mention[]): Mention[] {
  const found: Mention[] = [];
  for (const m of text.matchAll(/@/g)) {
    const who = longest(people, text.slice(m.index + 1), p => p.name);
    if (!who) continue;
    for (const p of people)                                  // several may share a name
      if (p.name.toLowerCase() === who.name.toLowerCase() && !found.some(f => f.key === p.key && f.name === p.name)) found.push(p);
  }
  return found;
}

/** `text` in pieces, so the names in it can be shown apart. */
export function splitMentions(text: string, mentions: Mention[]): { text: string; mention?: Mention }[] {
  const out: { text: string; mention?: Mention }[] = [];
  let from = 0;
  for (const m of text.matchAll(/@/g)) {
    if (m.index < from) continue;
    const who = longest(mentions, text.slice(m.index + 1), p => p.name);
    if (!who) continue;
    const end = m.index + 1 + who.name.length;
    if (m.index > from) out.push({ text: text.slice(from, m.index) });
    out.push({ text: text.slice(m.index, end), mention: who });
    from = end;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}
