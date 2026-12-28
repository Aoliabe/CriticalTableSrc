// pace.ts — how often one open window may do something.
import { tooMany } from "./errors";

/** Refuses the call after `burst` of them within `ms`. */
export function createPace(burst: number, ms: number) {
  const recent: number[] = [];
  return () => {
    const now = Date.now();
    while (recent.length && now - recent[0]! > ms) recent.shift();
    if (recent.length >= burst) throw tooMany("Slow down a little");
    recent.push(now);
  };
}

/** The same for each of many (by account, from any page). Those who did nothing for a while are forgotten. */
export function createPaces(burst: number, ms: number) {
  const paces = new Map<string | number, { pace: Pace; at: number }>();
  return (who: string | number) => {
    const now = Date.now();
    if (paces.size > 500) for (const [k, v] of paces) if (now - v.at > ms) paces.delete(k);
    const own = paces.get(who) ?? { pace: createPace(burst, ms), at: now };
    own.at = now;
    paces.set(who, own);
    own.pace();
  };
}
export type Pace = ReturnType<typeof createPace>;
