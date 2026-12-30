// quietHours.ts — the quietest stretches of the week, for restarts, backups and updates.
import { WEEK_HOURS } from "@criticaltable/shared";

export const QUIET_HOURS = 3;
export type Quiet = { day: number; hour: number; total: number };

/** The `count` quietest stretches of QUIET_HOURS, each on a different day, in week order. `total` is the week in UTC; `offset`: hours
 *  ahead of UTC here. Between equal ones, the one furthest from busy hours wins: its hours around it are compared too. */
export function quietest(total: number[], offset: number, count = 3): Quiet[] {
  const at = (i: number) => total[((i - offset) % WEEK_HOURS + WEEK_HOURS) % WEEK_HOURS] ?? 0;
  const sum = (start: number, around: number) => {
    let n = 0;
    for (let i = start - around; i < start + QUIET_HOURS + around; i++) n += at(i);
    return n;
  };
  const all = Array.from({ length: WEEK_HOURS }, (_, i) => ({ i, by: [0, 1, 2, 3, 4, 6, 8, 12].map(r => sum(i, r)) }))
    .sort((a, b) => { const k = a.by.findIndex((n, x) => n !== b.by[x]); return k < 0 ? a.i - b.i : a.by[k]! - b.by[k]!; });
  const found: Quiet[] = [];
  for (const { i, by } of all) {
    const day = Math.floor(i / 24);
    if (found.length < count && !found.some(f => f.day === day)) found.push({ day, hour: i % 24, total: by[0]! });
  }
  return found.sort((a, b) => a.day - b.day);
}
