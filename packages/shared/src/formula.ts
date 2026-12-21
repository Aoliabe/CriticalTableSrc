// formula.ts — small sums a master writes for a token's own values: "0", "-max(10, %HP.max / 2)", "%{Temp HP} + 5".
// Numbers, + − * /, ( ), max(…), min(…), and the token's resources: %HP is what it has now, %HP.max its most. Division
// rounds down (as RPG books halve). Read here without eval, the same on the pages and on the server.

export const MATH = { text: 80, parts: 60, depth: 8 } as const;
/** A resource's value on the token by name: now, or its most; null when it hasn't any. */
export type MathLook = (name: string, max: boolean) => number | null;

type Part = { n: number } | { ref: string; max: boolean } | { op: string } | { fn: "max" | "min" };
const PART = /\s*(?:(\d{1,4})(?![\p{L}\p{N}_])|%\{\s*([^{}%]{1,40}?)\s*\}(\.max\b)?|%([\p{L}\p{N}_]{1,40})(\.max\b)?|(max|min)\s*(?=\()|([-+*/(),]))\s*/iuy;

function partsOf(text: string): Part[] | null {
  if (text.length > MATH.text) return null;
  const out: Part[] = [];
  PART.lastIndex = 0;
  while (PART.lastIndex < text.length) {
    const at = PART.lastIndex, m = PART.exec(text);
    if (!m || PART.lastIndex === at || out.length >= MATH.parts) return null;
    if (m[1]) out.push({ n: Number(m[1]) });
    else if (m[2] || m[4]) out.push({ ref: (m[2] ?? m[4])!.replace(/\s+/g, " "), max: !!(m[3] ?? m[5]) });
    else if (m[6]) out.push({ fn: m[6].toLowerCase() as "max" | "min" });
    else out.push({ op: m[7]! });
  }
  return out.length ? out : null;
}

/** The formula's value on a token, or null when it isn't one. A resource the token hasn't counts 0. */
export function mathOf(text: string, look: MathLook = () => null): number | null {
  const found = partsOf(text);
  if (!found) return null;
  const parts: Part[] = found;
  let i = 0, bad = false;
  const op = (o: string) => { const p = parts[i]; if (p && "op" in p && p.op === o) { i++; return true; } return false; };
  function sum(depth: number): number {
    if (depth > MATH.depth) { bad = true; return 0; }
    let n = product(depth);
    for (;;) {
      if (op("+")) n += product(depth); else if (op("-")) n -= product(depth); else return n;
    }
  }
  function product(depth: number): number {
    let n = unary(depth);
    for (;;) {
      if (op("*")) n *= unary(depth);
      else if (op("/")) { const d = unary(depth); if (d === 0) { bad = true; return 0; } n = Math.floor(n / d); }
      else return n;
    }
  }
  function unary(depth: number): number {
    if (op("-")) return -unary(depth);
    if (op("+")) return unary(depth);
    const p = parts[i++];
    if (!p) { bad = true; return 0; }
    if ("n" in p) return p.n;
    if ("ref" in p) return look(p.ref, p.max) ?? 0;
    if ("fn" in p) {
      if (!op("(")) { bad = true; return 0; }
      const all = [sum(depth + 1)];
      while (op(",")) all.push(sum(depth + 1));
      if (!op(")")) bad = true;
      return p.fn === "max" ? Math.max(...all) : Math.min(...all);
    }
    if (p.op === "(") { const n = sum(depth + 1); if (!op(")")) bad = true; return n; }
    bad = true;
    return 0;
  }
  const n = sum(0);
  return bad || i !== parts.length || !Number.isFinite(n) ? null : Math.max(-99999, Math.min(99999, Math.round(n)));
}

/** The names a formula asks for: "max(10, %Damage/2)" -> ["Damage"]. */
export const mathRefs = (text: string): string[] => (partsOf(text) ?? []).flatMap(p => ("ref" in p ? [p.ref] : []));
/** `text` with its values (%HP, %{Temp HP}, %HP.max) written as the numbers `look` gives (0 when it hasn't them): "1d20+%Fort" -> "1d20+5". */
export function withValues(text: string, look: MathLook): string {
  return text.replace(/%(?:\{([^{}%]{1,40})\}|([\p{L}\p{N}_]+))(\.max)?/gu, (_m, braced: string | undefined, bare: string | undefined, max: string | undefined) =>
    String(Math.round(look((braced ?? bare)!.trim(), !!max) ?? 0)))
    .replace(/\+-/g, "-").replace(/--/g, "+");
}
/** A formula as it's kept (spaces trimmed), "" for none, or null when it isn't one. */
export function cleanMath(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw)) raw = String(Math.round(raw));
  if (typeof raw !== "string") return raw === undefined || raw === null ? "" : null;
  const s = raw.trim().replace(/\s+/g, " ");
  return !s ? "" : mathOf(s) === null ? null : s;
}
