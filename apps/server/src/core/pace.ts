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
export type Pace = ReturnType<typeof createPace>;
