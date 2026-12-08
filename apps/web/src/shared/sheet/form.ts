// form.ts — what's typed in a sheet's fields, over what its PDF says; and Acrobat's plain formulas (sums and the like), worked out
// here, since a PDF's own scripts never run. Nothing here knows of PDFs.
import type { SheetValue, SheetValues } from "@criticaltable/shared";
import type { Formula, SheetField, SheetInput } from "./types";

const OPS: readonly Formula["op"][] = ["SUM", "PRD", "AVG", "MIN", "MAX"];

/** `AFSimple_Calculate("SUM", new Array("a", "b"))`, or with "a, b": the only formulas worked out. */
export function simpleFormula(script: string): Formula | null {
  const m = /^\s*AFSimple_Calculate\(\s*["'](\w+)["']\s*,\s*(?:new\s+Array\s*\(([^)]*)\)|\[([^\]]*)\]|["']([^"']*)["'])\s*\)\s*;?\s*$/.exec(script);
  const op = m?.[1]?.toUpperCase() as Formula["op"];
  if (!m || !OPS.includes(op)) return null;
  const of = m[4] !== undefined ? m[4].split(",").map(s => s.trim()) : [...(m[2] ?? m[3] ?? "").matchAll(/["']([^"']+)["']/g)].map(x => x[1]!.trim());
  return of.filter(Boolean).length ? { op, of: of.filter(Boolean) } : null;
}

/** `AFNumber_Format(2, …)`: its decimals. */
export function decimalsOf(script: string): number | undefined {
  const m = /AFNumber_Format\(\s*(\d+)/.exec(script);
  return m ? Math.min(10, Number(m[1])) : undefined;
}

/** As Acrobat reads a field for its sums: "+3", "1,5", "12 ft" → 3, 1.5, 12; nothing → 0. */
export function numberOf(v: SheetValue | undefined): number {
  if (typeof v === "boolean") return 0;
  const m = /[-+]?\d+(?:[.,]\d+)?/.exec(String(v ?? ""));
  return m ? Number(m[0].replace(",", ".").replace("+", "")) : 0;
}

function worked(f: Formula, ns: number[]): number {
  switch (f.op) {
    case "SUM": return ns.reduce((a, b) => a + b, 0);
    case "PRD": return ns.reduce((a, b) => a * b, 1);
    case "AVG": return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : 0;
    case "MIN": return ns.length ? Math.min(...ns) : 0;
    case "MAX": return ns.length ? Math.max(...ns) : 0;
  }
}
const shownAs = (n: number, decimals?: number) => (decimals !== undefined ? n.toFixed(decimals) : String(Math.round(n * 1e9) / 1e9));

/** Each field's value now: what's typed in it, or what the PDF says. */
export function valuesNow(inputs: SheetInput[], typed: SheetValues): SheetValues {
  const out: SheetValues = {};
  for (const i of inputs) if (!(i.name in out)) out[i.name] = i.name in typed ? typed[i.name]! : i.value;
  return out;
}

/** The fields whose formula gives something else than they show, with what it gives; formulas of formulas too. */
export function recalculated(inputs: SheetInput[], now: SheetValues): SheetValues {
  const formulas = new Map<string, SheetInput>();
  for (const i of inputs) if (i.formula && !formulas.has(i.name)) formulas.set(i.name, i);
  const values = { ...now }, out: SheetValues = {};
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (const [name, i] of formulas) {
      const v = shownAs(worked(i.formula!, i.formula!.of.filter(n => n in values).map(n => numberOf(values[n]))), i.decimals);
      if (values[name] !== v) { values[name] = out[name] = v; changed = true; }
    }
    if (!changed) break;
  }
  return out;
}

/** The sheet's fields with what's typed in them, as the rules that find rolls and resources read them. */
export function withTyped<F extends SheetField>(fields: F[], typed: SheetValues): F[] {
  return fields.map(f => (typeof typed[f.name] === "string" && !f.printed ? { ...f, text: (typed[f.name] as string).replace(/\s+/g, " ").trim() } : f));
}
