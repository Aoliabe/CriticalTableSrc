// grants.ts — what a class, a race or a background picked from the system brings to the sheet (LibraryAction.grants): its abilities,
// and on a sheet made here its numbers too. A sheet that came finished (Roll20, a PDF, another app's) has those already, so it's
// only offered abilities. Everything is listed first (`grantsOf`); only what's ticked is written (`grantsChange`), as the
// character's own changes: attribute increases stay on the entry that gives them (its `changes`), so the scores keep what was typed.
import type { Grants, LibraryAction, SheetValue } from "@criticaltable/shared";
import { changeText, cleanChanges, type PassiveChange } from "./changes";
import { nameKey, num } from "./formula";
import type { JsonEntry } from "./json";
import { fromLibraryChange, libraryNamed, type EditedEntry, type EditedSheet } from "./jsonEdits";

type Change = Record<string, SheetValue | null>;
/** Something offered. `fresh`: of a level not taken before (ticked to start with). */
export type GrantRow = { key: string; what: "entry" | "number"; text: string; level: number; fresh: boolean; change: (n: number) => Change; line?: PassiveChange };
export type Granted = { rows: GrantRow[]; choose: { text: string; level: number }[] };

const all = (sheet: EditedSheet) => sheet.sections.flatMap(s => s.entries.map(e => ({ e, s })));
const named = (sheet: EditedSheet, name: string) => all(sheet).find(x => nameKey(x.e.label) === nameKey(name))?.e;
const levelIn = (e: JsonEntry) => Math.max(0, Math.floor(num(e.value) ?? 0));
const grantsAt = (library: readonly LibraryAction[], e: EditedEntry, kind?: string) => (e.from ? libraryNamed(library, e.from, kind)?.grants : undefined);
/** It goes by levels: a class, or what's picked inside one. */
export const leveled = (g: Grants) => !!g.per || g.steps.some(s => s.level);
/** The other entries with levels of the same sort (the other classes). */
const siblings = (sheet: EditedSheet, library: readonly LibraryAction[], g: Grants, id: string) =>
  !g.per ? [] : all(sheet).filter(({ e, s }) => { const per = e.id !== id && grantsAt(library, e, s.kind)?.per; return !!per && nameKey(per) === nameKey(g.per!); }).map(x => x.e);

/** The level to start from: the one it's at, else the sheet's, or 1 for another class. */
export function levelOf(sheet: EditedSheet, library: readonly LibraryAction[], g: Grants, entry: EditedEntry): number {
  if (levelIn(entry)) return levelIn(entry);
  if (siblings(sheet, library, g, entry.id).length) return 1;
  return Math.max(1, levelIn(named(sheet, g.per ?? "Level") ?? { label: "" }));
}

const toKey = (c: PassiveChange) => `${nameKey(c.to)}|${c.part ?? ""}`;
const words = (list: string) => list.split(",").map(x => x.trim()).filter(Boolean);

/** What it offers this sheet at that level: only what isn't there yet. `made`: a sheet made here. */
export function grantsOf(sheet: EditedSheet, library: readonly LibraryAction[], g: Grants, entry: EditedEntry, level: number, made: boolean): Granted {
  const home = sheet.sections.find(s => s.entries.some(e => e.id === entry.id)), had = levelIn(entry), others = siblings(sheet, library, g, entry.id);
  const first = others.every(o => o.id.slice(o.id.lastIndexOf("/")) > entry.id.slice(entry.id.lastIndexOf("/")));   // keys go by when they were added
  const steps = g.steps.filter(s => (s.level ?? 1) <= level && (s.first === undefined || s.first === first));
  const rows = new Map<string, GrantRow>(), fill = (t: string) => t.replace(/\{level\}/g, String(level));
  const put = (r: GrantRow) => { const was = rows.get(r.key); rows.set(r.key, was ? { ...r, fresh: r.fresh || was.fresh } : r); };

  for (const s of steps) for (const [title, labels] of Object.entries(s.entries ?? {})) {
    const section = sheet.sections.find(x => nameKey(x.title) === nameKey(title)) ?? home, at = s.level ?? 1;
    if (!section) continue;
    for (const label of labels) {
      const item = libraryNamed(library, label, section.kind), key = `entry|${nameKey(label)}`;
      if (!item || rows.has(key)) continue;
      const there = sheet.sections.some(x => x.entries.some(e => libraryNamed(library, e.from ?? e.label, x.kind) === item));
      if (there) continue;
      put({ key, what: "entry", text: item.label, level: at, fresh: made && at > had, change: n => {
        const c: Change = fromLibraryChange(section.title, item.label, n), id = Object.keys(c)[0]!.slice(0, -"|new".length);
        return !made && item.passive?.changes ? { ...c, [`${id}|on`]: false } : c;          // a finished sheet's numbers have it already
      } });
    }
  }
  const choose = steps.flatMap(s => ((s.level ?? 1) > had || had >= level ? s.choose ?? [] : []).map(text => ({ text, level: s.level ?? 1 })));
  if (!made) return { rows: [...rows.values()], choose: [] };

  const added = new Map<string, string[]>(), wanted = new Map<string, PassiveChange & { at: number }>();
  for (const s of steps) {
    const at = s.level ?? 1, fresh = at > had;
    for (const [name, v] of Object.entries(s.set ?? {})) {
      const max = /^(.*\S)\s*\(max\)$/i.exec(name), e = named(sheet, max ? max[1]! : name), f = max ? "max" as const : "value" as const;
      if (!e || e.formulas?.[f] || (e[f] !== undefined && e[f] !== "" && num(e[f]) !== 0)) continue;
      put({ key: `set|${e.id}|${f}`, what: "number", text: `${name}: ${fill(v)}`, level: at, fresh, change: () => ({ [`${e.id}|${f}`]: fill(v) }) });
    }
    for (const [name, v] of Object.entries(s.add ?? {})) {
      const e = named(sheet, name);
      if (!e || e.formulas?.value) continue;
      const was = String(e.value ?? "").trim(), have = [...words(was), ...(added.get(e.id) ?? [])].map(w => nameKey(w));
      const more = [...(added.get(e.id) ?? []), ...words(v).filter(w => !have.includes(nameKey(w)))];
      if (!more.length) continue;
      added.set(e.id, more);
      put({ key: `add|${e.id}`, what: "number", text: `${e.label}: ${more.join(", ")}`, level: at, fresh, change: () => ({ [`${e.id}|value`]: [was, ...more].filter(Boolean).join(", ") }) });
    }
    for (const name of s.check ?? []) {
      const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(name), whole = named(sheet, name), e = whole ?? (m ? named(sheet, m[1]!) : undefined);
      const n = e?.parts?.findIndex(p => p.check && (whole || nameKey(p.label) === nameKey(m![2]!))) ?? -1, part = e?.parts?.[n];
      if (!e || !part || part.on) continue;
      put({ key: `check|${e.id}|${n}`, what: "number", text: `${e.label}: ${part.label}`, level: at, fresh, change: () => ({ [`${e.id}|p${n}on`]: true }) });
    }
    for (const c of cleanChanges(fill(s.changes ?? ""))) wanted.set(toKey(c), { ...c, at });
  }
  const now = new Map((entry.passive?.changes as PassiveChange[] | undefined ?? []).map(c => [toKey(c), changeText(c)]));
  for (const [k, { at, ...c }] of wanted) {
    if (now.get(k) !== changeText(c)) put({ key: `changes|${k}`, what: "number", text: changeText(c), level: at, fresh: at > had || now.has(k), change: () => ({}), line: c });
  }
  if (g.per) {
    const total = named(sheet, g.per), sum = level + others.reduce((n, o) => n + (levelIn(o) || 1), 0);
    if (total && !total.formulas?.value && sum > levelIn(total)) put({ key: "per", what: "number", text: `${total.label}: ${sum}`, level: 1, fresh: true, change: () => ({ [`${total.id}|value`]: String(sum) }) });
  }
  return { rows: [...rows.values()], choose };
}

/** What's ticked, as the sheet's changes; its level is kept on the entry itself. */
export function grantsChange(g: Grants, entry: EditedEntry, rows: readonly GrantRow[], level: number): Change {
  const out: Change = {};
  rows.forEach((r, n) => Object.assign(out, r.change(n)));
  const lines = rows.flatMap(r => (r.line ? [r.line] : []));
  if (lines.length) {
    const kept = new Map((entry.passive?.changes as PassiveChange[] | undefined ?? []).map(c => [toKey(c), c]));
    for (const c of lines) kept.set(toKey(c), c);
    out[`${entry.id}|changes`] = [...kept.values()].map(changeText).join("\n");
    if (!entry.check) { out[`${entry.id}|check`] = true; out[`${entry.id}|on`] = true; }
  }
  if (leveled(g) && levelIn(entry) !== level) out[`${entry.id}|value`] = String(level);
  return out;
}
