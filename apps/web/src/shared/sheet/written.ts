// written.ts — dice, numbers and criticals, as people write them.
const DICE = /^[+-]?\s*\d*d\d+(\s*[+-]\s*(\d*d\d+|\d+))*$/i;
const NUMBER = /^[+-]?\s*\d{1,3}\s*%?$/;

/** "d20 + 4" → "1d20+4"; null when it isn't dice. */
export function diceOf(text: string): string | null {
  const t = text.trim().replace(/[–−]/g, "-");
  return DICE.test(t) ? t.replace(/\s+/g, "").replace(/^\+/, "").replace(/(^|[+-])d/gi, "$11d").replace(/[+-]0+$/, "").toLowerCase() : null;
}
/** Dice, whatever is said about them behind: "1d8+3 piercing". */
export const damageOf = (text: string) => diceOf(text) ?? diceOf(/^\s*\d*d\d+(?:\s*[+\-–−]\s*\d+)*(?=\s*[\p{L}(/,])/iu.exec(text)?.[0] ?? "");
export function numberOf(text: string): number | null {
  const t = text.trim().replace(/[–−]/g, "-");
  return NUMBER.test(t) ? Number(t.replace(/[\s%]+/g, "")) : null;
}
const signed = (n: number) => (n === 0 ? "" : n > 0 ? `+${n}` : String(n));
export const d20 = (n: number) => `1d20${signed(n)}`;

/** "19/x3", "19/2", "x3", "19", "18-20/x2"; null when it isn't a critical. */
export function criticalOf(text: string): { threat: number; times: number } | null {
  const t = text.replace(/\s+/g, "").toLowerCase().replace(/[×*]/g, "x");
  const m = /^(?:(\d{1,2})(?:[-–](?:20|\d{1,2}))?)?(?:[/|]?x?(\d))?$/.exec(t);
  if (!t || !m || (!m[1] && !m[2])) return null;
  if (m[1] && !m[2] && !/^\d{2}/.test(t)) return /^\d$/.test(t) ? { threat: 20, times: Number(m[1]) } : null;
  const threat = m[1] ? Number(m[1]) : 20, times = m[2] ? Number(m[2]) : 2;
  return threat >= 2 && threat <= 20 && times >= 1 && times <= 10 ? { threat, times } : null;
}
