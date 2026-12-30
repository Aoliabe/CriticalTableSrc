// activity.ts — which hours of the week tables are in use, for the admin page: read from the chat and dice of the last 4 weeks
// (session_messages), only when asked. A table that doesn't chat or roll in an hour isn't seen.
import { WEEK_HOURS } from "@criticaltable/shared";
import type { Db } from "../../core/db";

export const ACTIVITY_WEEKS = 4;
const HOUR = 3_600_000;
/** 1970-01-01 was a Thursday: hours since then → hour of the week, UTC, Sunday 00:00 first (as the cards keep it). */
const weekHour = (h: number) => (h + 4 * 24) % WEEK_HOURS;

/** Per hour of the week: `total`, the tables active in it, added over the weeks; `busiest`, the most in one week. */
export type Activity = { weeks: number; total: number[]; busiest: number[] };

export function createActivity(db: Pick<Db, "rows">, now = Date.now) {
  return {
    async week(): Promise<Activity> {
      // whole hours, this one included: each hour of the week comes exactly ACTIVITY_WEEKS times
      const from = Math.floor(now() / HOUR) + 1 - ACTIVITY_WEEKS * WEEK_HOURS;
      const rows = await db.rows<{ h: number | string; tables: number | string }>(
        `SELECT FLOOR(UNIX_TIMESTAMP(created_at) / 3600) AS h, COUNT(DISTINCT session_id) AS tables
           FROM session_messages WHERE created_at >= FROM_UNIXTIME(?) GROUP BY h`, [from * 3600]);
      const total = Array<number>(WEEK_HOURS).fill(0), busiest = Array<number>(WEEK_HOURS).fill(0);
      for (const r of rows) {
        const i = weekHour(Number(r.h)), n = Number(r.tables);
        total[i]! += n;
        busiest[i] = Math.max(busiest[i]!, n);
      }
      return { weeks: ACTIVITY_WEEKS, total, busiest };
    },
  };
}
export type TableActivity = ReturnType<typeof createActivity>;
