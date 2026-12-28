// dieSteps.ts — a weapon's damage moved along one of the system's lists ("Passos de Dano"): a kind's formula field that names a
// list takes "+1" as one step up it, not as 1 more. Each of the list's options is a die, its text columns "-1", "+1", "+2"… what it
// becomes; a list with none is a ladder, "+1" the next option. The steps are added up and looked up once, from the first die written.
import type { ActionList } from "@criticaltable/shared";
import { nameKey } from "./formula";

/** "+1", "-2": so many steps; undefined for anything else ("+1d6", "2", "=…"). */
export const stepsIn = (v: string | number): number | undefined => (typeof v === "string" && /^\s*[+-]\s*\d+\s*$/.test(v) ? Number(v.replace(/\s/g, "")) : undefined);

const FIRST = /^(\s*=?\s*\(*\s*)(\d*d\d+|\d+)(?![\dd.])/i;
const columnsOf = (list: ActionList) => (list.columns ?? []).flatMap(c => { const n = stepsIn(c.name); return n ? [{ name: c.name, n }] : []; });

/** The die so many steps away: past the row's last column it goes on from there, and stays at the last one the list has. */
function dieAt(list: ActionList, die: string, by: number): string | undefined {
  const at = (d: string) => list.options.findIndex(o => nameKey(o.name) === nameKey(/^d/i.test(d) ? `1${d}` : d));
  let i = at(die), now = die;
  if (i < 0) return undefined;
  const columns = columnsOf(list);
  if (!columns.length) return list.options[Math.max(0, Math.min(list.options.length - 1, i + by))]!.name;
  for (let left = by; left && i >= 0; i = at(now)) {
    const row = list.options[i]!.cells ?? {};
    const reach = columns.filter(c => Math.sign(c.n) === Math.sign(left) && Math.abs(c.n) <= Math.abs(left) && row[c.name] !== undefined).sort((a, b) => Math.abs(b.n) - Math.abs(a.n))[0];
    if (!reach) break;
    now = String(row[reach.name]);
    left -= reach.n;
  }
  return now;
}

/** A damage with its first die moved `by` steps, the rest kept ("1d8+1d6" → "1d10+1d6"); one that isn't on the list stays as it is. */
export function steppedDice<T extends string | number>(now: T, by: number, list: ActionList): T | string {
  const text = String(now), m = FIRST.exec(text), die = m && by ? dieAt(list, m[2]!, by) : undefined;
  return die === undefined ? now : `${m![1]}${die}${text.slice(m![0].length)}`;
}
