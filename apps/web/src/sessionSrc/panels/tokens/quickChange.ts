// quickChange.ts — what "+x", "-x" or a plain number typed over a token's resource makes of it.
import type { ResourceValue } from "@criticaltable/shared";

const LIMIT = 99_999;

/**
 * The value after `typed`: "+5" adds, "-5" takes away, "12" sets it. A bar's "+" stops at its maximum; a bar with no maximum
 * yet, or a single value, has no such stop. Null when `typed` is none of those.
 */
export function quickChange(value: ResourceValue, typed: string, bar: boolean): ResourceValue | null {
  const m = /^\s*([+\-–−]?)\s*(\d{1,5})\s*$/.exec(typed);
  if (!m) return null;
  const n = Number(m[2]), sign = m[1] === "+" ? 1 : m[1] ? -1 : 0;
  const now = value.v ?? 0;
  let v = sign === 0 ? n : now + sign * n;
  if (bar && sign > 0 && value.m !== null && v > value.m) v = Math.max(now, value.m);
  v = Math.max(-LIMIT, Math.min(LIMIT, v));
  return { v, m: bar ? value.m : null };
}
