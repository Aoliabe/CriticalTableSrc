import type { ResourceValue } from "@criticaltable/shared";

/** The value after what was typed: "12" sets it, "-7" and "+3" change it (between 0 and the maximum). Undefined: not a number. */
export function changedBy(typed: string, { v, m }: ResourceValue): number | null | undefined {
  const t = typed.replace(/\s+/g, "").replace("−", "-");
  if (!t) return null;
  if (!/^[+-]?\d{1,5}$/.test(t)) return undefined;
  const n = Number(t);
  if (!/^[+-]/.test(t)) return n;
  return Math.min(m ?? Infinity, Math.max(0, (v ?? m ?? 0) + n));
}
