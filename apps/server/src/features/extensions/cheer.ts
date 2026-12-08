// cheer.ts — an example extension: the table cheers a natural max on a d20 or bigger ("Natural 20 for Lia!").
import type { ChatMessage } from "@criticaltable/shared";
import type { Extension } from "./extensions";

/** The die size of a lone die (d20 or more) that rolled its max; null when there is none. */
export function naturalMax(m: ChatMessage): number | null {
  for (const p of m.result?.parts ?? []) {
    if (p.kind !== "dice" || p.fate || p.sides < 20) continue;
    if (p.rolls.some(d => d.kept && !d.extra && d.value === p.sides)) return p.sides;
  }
  return null;
}

export const cheer: Extension = ({ hooks, announce }) => {
  hooks.on("roll", ({ sessionId, message: m }) => {
    const n = naturalMax(m);
    if (n && m.name) return announce(sessionId, `Natural ${n} for ${m.name}!`);
  });
};
