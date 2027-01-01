// grants.ts — what a class, a race or a background picked from the system brings to the sheet (LibraryAction.grants): its abilities,
// and on a sheet made here its numbers too. A sheet that came finished (Roll20, a PDF, another app's) has those already, so it's
// only offered abilities. Everything is listed first (`grantsOf`); only what's ticked is written (`grantsChange`), as the
// character's own changes: attribute increases stay on the entry that gives them (its `changes`), so the scores keep what was typed.
// What it lets the player choose (`GrantStep.pick`) is remembered on the entry too (its `picks`), so it can be changed later.
import type { CreationStep, Grants, GrantPick, LibraryAction, SheetValue } from "@criticaltable/shared";
import { changeText, cleanChanges, type PassiveChange } from "./changes";
import { nameKey, num } from "./formula";
import type { JsonEntry } from "./json";
import { cellKey, fromLibraryChange, libraryNamed, type EditedEntry, type EditedSheet, type Picked } from "./jsonEdits";

type Change = Record<string, SheetValue | null>;
/** Something offered. `fresh`: of a level not taken before (ticked to start with). */
export type GrantRow = { key: string; what: "entry" | "number"; text: string; level: number; fresh: boolean; change: (n: number) => Change; line?: PassiveChange };
/** A choice, with what may be taken now (what the sheet has otherwise is left out) and what was. `fresh`: of a level not taken before. */
export type PickRow = { key: string; pick: GrantPick; n: number; level: number; fresh: boolean; options: { name: string; text?: string }[]; had: string[] };
export type Granted = { rows: GrantRow[]; picks: PickRow[]; choose: { text: string; level: number }[] };

export const all = (sheet: EditedSheet) => sheet.sections.flatMap(s => s.entries.map(e => ({ e, s })));
const named = (sheet: EditedSheet, name: string) => all(sheet).find(x => nameKey(x.e.label) === nameKey(name))?.e;
/** Where `set` and `add` write: "PV", "PV (max)", or a table's cell, "Metros (Terrestre)". `now`: what's there, a formula as it's written. */
export function placeOf(sheet: EditedSheet, name: string): { e: EditedEntry; key: string; now: unknown; formula?: string } | undefined {
  const whole = named(sheet, name), m = whole ? null : /^(.*\S)\s*\(([^()]+)\)$/.exec(name), e = whole ?? (m ? named(sheet, m[1]!) : undefined);
  if (!e) return undefined;
  const f = m && !/^max$/i.test(m[2]!) ? sheet.sections.find(s => s.entries.some(x => x.id === e.id))?.fields?.find(x => nameKey(x.name) === nameKey(m[2]!)) : undefined;
  if (f) return { e, key: cellKey(e.id, f.name), now: e.cells?.[f.name], formula: e.cellFormulas?.[f.name] };
  const part = !m ? "value" as const : /^max$/i.test(m[2]!) ? "max" as const : undefined;
  return part && { e, key: `${e.id}|${part}`, now: e[part], formula: e.formulas?.[part] };
}
export const levelIn = (e: JsonEntry) => Math.max(0, Math.floor(num(e.value) ?? 0));
export const grantsAt = (library: readonly LibraryAction[], e: EditedEntry, kind?: string) => (e.from ? libraryNamed(library, e.from, kind)?.grants : undefined);
/** It goes by levels: a class, or what's picked inside one. */
export const leveled = (g: Grants) => !!g.per || g.steps.some(s => s.level);
/** The other entries with levels of the same sort (the other classes). */
const siblings = (sheet: EditedSheet, library: readonly LibraryAction[], g: Grants, id: string) =>
  !g.per ? [] : all(sheet).filter(({ e, s }) => { const per = e.id !== id && grantsAt(library, e, s.kind)?.per; return !!per && nameKey(per) === nameKey(g.per!); }).map(x => x.e);

/** The saved actions a choice offers: by name, of its sort, or by their fields (one an action doesn't have counts as 0). */
function offered(library: readonly LibraryAction[], p: GrantPick, kind?: string): LibraryAction[] {
  if (p.from) return p.from.flatMap(l => libraryNamed(library, l, kind) ?? []);
  const where = Object.entries(p.where ?? {}).map(([k, v]) => [nameKey(k), words(v).map(w => nameKey(w))] as const);
  return library.filter(x => {
    if (p.sort && nameKey(x.sort ?? "") !== nameKey(p.sort)) return false;
    if (kind && typeof x.action.kind === "string" && nameKey(x.action.kind) !== nameKey(kind)) return false;
    const fields = Object.entries((x.action.fields ?? {}) as Record<string, unknown>);
    return where.every(([k, any]) => words(String(fields.find(([f]) => nameKey(f) === k)?.[1] ?? "0")).some(w => any.includes(nameKey(w))));
  });
}
/** The entry whose choices this one is among (a subclass's class), when the sheet has it. */
function parentOf(sheet: EditedSheet, library: readonly LibraryAction[], entry: EditedEntry) {
  const item = entry.from ? library.find(x => x === libraryNamed(library, entry.from!)) : undefined;
  return item && all(sheet).find(({ e, s }) => e.id !== entry.id && !!grantsAt(library, e, s.kind)?.per
    && grantsAt(library, e, s.kind)!.steps.some(x => x.pick?.some(p => (p.does ?? "entry") === "entry" && offered(library, p).includes(item))))?.e;
}

/** The level to start from: the one it's at, else the sheet's, or 1 for another class. What's picked inside a class goes by the class's, and
 *  what has levels outside one (a race) by the sheet's. */
export function levelOf(sheet: EditedSheet, library: readonly LibraryAction[], g: Grants, entry: EditedEntry): number {
  const own = levelIn(entry), parent = g.per ? undefined : parentOf(sheet, library, entry);
  if (parent) return Math.max(1, own, levelIn(parent));
  if (own && g.per) return own;
  if (siblings(sheet, library, g, entry.id).length) return 1;
  return Math.max(1, own, levelIn(named(sheet, g.per ?? library.find(x => x.grants?.per)?.grants?.per ?? "Level") ?? { label: "" }));
}

/** Entries with more to give after this one was confirmed: those just added, those picked inside it that its level passed, and, after a
 *  class, those with levels outside any class (a race's) that the sheet's passed. */
export function nextOf(sheet: EditedSheet, library: readonly LibraryAction[], id: string, added: readonly string[]): EditedEntry[] {
  const every = all(sheet), at = every.find(x => x.e.id === id), isClass = !!at && !!grantsAt(library, at.e, at.s.kind)?.per;
  return every.filter(({ e, s }) => {
    const g = e.id === id ? undefined : grantsAt(library, e, s.kind);
    if (!g) return false;
    if (added.includes(e.id)) return true;
    if (!leveled(g) || g.per) return false;
    const parent = parentOf(sheet, library, e);
    return (parent ? parent.id === id : isClass) && levelOf(sheet, library, g, e) > levelIn(e);
  }).map(x => x.e);
}

const toKey = (c: PassiveChange) => `${nameKey(c.to)}|${c.part ?? ""}`;
export const words = (list: string) => list.split(",").map(x => x.trim()).filter(Boolean);
/** The one that came first: the file's entries in their order, then the added ones, whose keys go by when they were added. */
export function before(sheet: EditedSheet, a: string, b: string) {
  const key = (id: string) => { const n = id.lastIndexOf("/+"); return n < 0 ? "" : id.slice(n + 1); }, x = key(a), y = key(b);
  if (x || y) return x < y;
  const ids = all(sheet).map(o => o.e.id);
  return ids.indexOf(a) < ids.indexOf(b);
}

export const pickKey = (level: number, p: GrantPick) => `${level}|${p.title}`;
/** The lines the choices put among an entry's changes. */
const pickedLines = (g: Grants, picked: Picked | undefined) =>
  g.steps.flatMap(s => (s.pick ?? []).flatMap(p => (p.does === "number" ? cleanChanges((picked?.[pickKey(s.level ?? 1, p)] ?? []).join("\n")) : [])));
/** An entry's changes without those lines: the ones always given, and the player's own. */
function otherLines(g: Grants, entry: EditedEntry): PassiveChange[] {
  const out = [...(entry.passive?.changes as PassiveChange[] | undefined ?? [])];
  for (const l of pickedLines(g, entry.picks)) { const i = out.findLastIndex(c => changeText(c) === changeText(l)); if (i >= 0) out.splice(i, 1); }
  return out;
}
/** The box a choice ticks in that entry: the one it names, else the first. */
export function boxOf(e: EditedEntry | undefined, to?: string) {
  const n = e?.parts?.findIndex(p => p.check && (!to || nameKey(p.label) === nameKey(to))) ?? -1;
  return n < 0 ? undefined : { key: `${e!.id}|p${n}on`, on: !!e!.parts![n]!.on };
}
/** The section a choice's saved action goes to: "Level {Level}" is filled with the action's own field. Without one, the first that fits. */
function sectionFor(sheet: EditedSheet, p: GrantPick, home?: EditedSheet["sections"][number], x?: LibraryAction) {
  const to = nameKey(p.to ?? "");
  if (!to.includes("{")) return sheet.sections.find(s => nameKey(s.title) === to) ?? home;
  const fields = Object.entries((x?.action.fields ?? {}) as Record<string, unknown>);
  if (x) { const title = to.replace(/\{([^}]*)\}/g, (_, f) => nameKey(String(fields.find(([k]) => nameKey(k) === f)?.[1] ?? "0"))); return sheet.sections.find(s => nameKey(s.title) === title); }
  const like = new RegExp(`^${to.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^}]*\}/g, ".+")}$`);
  return sheet.sections.find(s => like.test(nameKey(s.title)));
}
/** Its options on this sheet, sections taken for all their entries. */
function optionsOf(sheet: EditedSheet, library: readonly LibraryAction[], p: GrantPick, had: readonly string[], home?: EditedSheet["sections"][number]) {
  const mine = new Set(had.map(h => nameKey(h))), free = (name: string, taken: boolean) => mine.has(nameKey(name)) || !taken;
  const inside = (title: string) => sheet.sections.find(s => nameKey(s.title) === nameKey(title))?.entries.map(e => e.label);
  switch (p.does ?? "entry") {
    case "entry": {
      const kind = sectionFor(sheet, p, home)?.kind;
      const there = new Set(sheet.sections.flatMap(x => x.entries.map(e => libraryNamed(library, e.from ?? e.label, x.kind))));
      return offered(library, p, kind).filter(x => free(x.label, there.has(x))).map(x => ({ name: x.label, ...(x.text ? { text: x.text } : {}) }));
    }
    case "number": return (p.from ?? []).flatMap(line => {
      const c = cleanChanges(line)[0], names = c && !named(sheet, c.to) ? inside(c.to) : undefined;
      return (names ? names.map(to => changeText({ ...c!, to })) : c ? [changeText(c)] : []).map(name => ({ name }));
    });
    case "box": return (p.from ?? []).flatMap(n => (named(sheet, n) ? [n] : inside(n) ?? [])).filter(n => { const b = boxOf(named(sheet, n), p.to); return !!b && free(n, b.on); }).map(name => ({ name }));
    case "word": {
      const has = new Set(words(String(named(sheet, p.to ?? "")?.value ?? "")).map(w => nameKey(w)));
      return (p.from ?? []).filter(w => free(w, has.has(nameKey(w)))).map(name => ({ name }));
    }
  }
}

/** What it offers this sheet at that level: only what isn't there yet. `made`: a sheet made here. */
export function grantsOf(sheet: EditedSheet, library: readonly LibraryAction[], g: Grants, entry: EditedEntry, level: number, made: boolean): Granted {
  const home = sheet.sections.find(s => s.entries.some(e => e.id === entry.id)), had = levelIn(entry), others = siblings(sheet, library, g, entry.id);
  const first = others.every(o => before(sheet, entry.id, o.id));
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
  const picks = steps.flatMap(s => (s.pick ?? []).flatMap((p): PickRow[] => {
    if (!made && (p.does ?? "entry") !== "entry") return [];
    const at = s.level ?? 1, key = pickKey(at, p), mine = entry.picks?.[key] ?? [];
    return [{ key, pick: p, n: p.n ?? 1, level: at, fresh: at > had || had >= level, options: optionsOf(sheet, library, p, mine, home), had: mine }];
  }));
  const choose = steps.flatMap(s => ((s.level ?? 1) > had || had >= level ? s.choose ?? [] : []).map(text => ({ text, level: s.level ?? 1 })));
  if (!made) return { rows: [...rows.values()], picks, choose: [] };

  const added = new Map<string, string[]>(), wanted = new Map<string, PassiveChange & { at: number }>();
  for (const s of steps) {
    const at = s.level ?? 1, fresh = at > had;
    for (const [name, v] of Object.entries(s.set ?? {})) {
      const place = placeOf(sheet, name);
      if (!place || place.formula || (place.now !== undefined && place.now !== "" && num(place.now) !== 0)) continue;
      put({ key: `set|${place.key}`, what: "number", text: `${name}: ${fill(v)}`, level: at, fresh, change: () => ({ [place.key]: fill(v) }) });
    }
    for (const [name, v] of Object.entries(s.add ?? {})) {
      const place = placeOf(sheet, name);
      if (!place || place.formula) continue;
      const was = String(place.now ?? "").trim(), have = [...words(was), ...(added.get(place.key) ?? [])].map(w => nameKey(w));
      const more = [...(added.get(place.key) ?? []), ...words(v).filter(w => !have.includes(nameKey(w)))];
      if (!more.length) continue;
      added.set(place.key, more);
      put({ key: `add|${place.key}`, what: "number", text: `${place.e.label}: ${more.join(", ")}`, level: at, fresh, change: () => ({ [place.key]: [was, ...more].filter(Boolean).join(", ") }) });
    }
    for (const name of s.check ?? []) {
      const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(name), whole = named(sheet, name), e = whole ?? (m ? named(sheet, m[1]!) : undefined);
      const n = e?.parts?.findIndex(p => p.check && (whole || nameKey(p.label) === nameKey(m![2]!))) ?? -1, part = e?.parts?.[n];
      if (!e || !part || part.on) continue;
      put({ key: `check|${e.id}|${n}`, what: "number", text: `${e.label}: ${part.label}`, level: at, fresh, change: () => ({ [`${e.id}|p${n}on`]: true }) });
    }
    for (const c of cleanChanges(fill(s.changes ?? ""))) wanted.set(toKey(c), { ...c, at });
  }
  const now = new Map(otherLines(g, entry).reverse().map(c => [toKey(c), changeText(c)]));      // of several, the first
  for (const [k, { at, ...c }] of wanted) {
    if (now.get(k) !== changeText(c)) put({ key: `changes|${k}`, what: "number", text: changeText(c), level: at, fresh: at > had || now.has(k), change: () => ({}), line: c });
  }
  if (g.per) {
    const total = named(sheet, g.per), sum = level + others.reduce((n, o) => n + (levelIn(o) || 1), 0);
    if (total && !total.formulas?.value && sum > levelIn(total)) put({ key: "per", what: "number", text: `${total.label}: ${sum}`, level: 1, fresh: true, change: () => ({ [`${total.id}|value`]: String(sum) }) });
  }
  return { rows: [...rows.values()], picks, choose };
}

/** What's ticked and chosen, as the sheet's changes; its level is kept on the entry itself. `chosen`: by choice; one that isn't there
 *  stays as it was. What's no longer chosen is taken back. */
export function grantsChange(sheet: EditedSheet, library: readonly LibraryAction[], g: Grants, entry: EditedEntry, { rows, picks }: { rows: readonly GrantRow[]; picks: readonly PickRow[] }, level: number, chosen: Picked = {}): Change {
  const out: Change = {}, home = sheet.sections.find(s => s.entries.some(e => e.id === entry.id));
  let count = 0;
  for (const r of rows) Object.assign(out, r.change(count++));
  const now = { ...entry.picks };
  for (const { key, pick: p, had } of picks) {
    const want = chosen[key];
    if (!want || want.join("\n") === had.join("\n")) continue;
    if (want.length) now[key] = want; else delete now[key];
    const has = (list: readonly string[], x: string) => list.some(y => nameKey(y) === nameKey(x)), gone = had.filter(x => !has(want, x)), more = want.filter(x => !has(had, x));
    switch (p.does ?? "entry") {
      case "entry": {
        const kind = sectionFor(sheet, p, home)?.kind, of = (x: string) => sectionFor(sheet, p, home, libraryNamed(library, x, kind));
        for (const x of gone) { const e = of(x)?.entries.find(y => nameKey(y.from ?? "") === nameKey(x)); if (e) out[`${e.id}|gone`] = true; }
        for (const x of more) { const s = of(x); if (s) Object.assign(out, fromLibraryChange(s.title, x, count++)); }
        break;
      }
      case "box":
        for (const [list, on] of [[gone, false], [more, true]] as const) for (const x of list) { const b = boxOf(named(sheet, x), p.to); if (b) out[b.key] = on; }
        break;
      case "word": {
        const e = named(sheet, p.to ?? "");
        if (e && !e.formulas?.value) out[`${e.id}|value`] = [...words(String(out[`${e.id}|value`] ?? e.value ?? "")).filter(w => !has(gone, w)), ...more].join(", ");
      }
    }
  }
  const lines = otherLines(g, entry);
  for (const { line: c } of rows) if (c) { const i = lines.findIndex(x => toKey(x) === toKey(c)); if (i < 0) lines.push(c); else lines[i] = c; }
  const text = [...lines, ...pickedLines(g, now)].map(changeText).join("\n");
  if (text !== (entry.passive?.changes as PassiveChange[] | undefined ?? []).map(changeText).join("\n")) {
    out[`${entry.id}|changes`] = text;
    if (!entry.check) { out[`${entry.id}|check`] = true; out[`${entry.id}|on`] = true; }
  }
  if (JSON.stringify(now) !== JSON.stringify(entry.picks ?? {})) out[`${entry.id}|picks`] = JSON.stringify(now);
  if (leveled(g) && levelIn(entry) !== level) out[`${entry.id}|value`] = String(level);
  return out;
}

/** All an entry with grants put on the sheet by its level, as keys to compare with what others put there. */
function given(sheet: EditedSheet, library: readonly LibraryAction[], entry: EditedEntry, g: Grants): Set<string> {
  const level = Math.max(1, levelIn(entry)), out = new Set<string>(), fill = (t: string) => t.replace(/\{level\}/g, String(level));
  const box = (name: string, to?: string) => { const b = boxOf(named(sheet, name), to); if (b?.on) out.add(`box|${b.key}`); };
  const text = (name: string, list: readonly string[]) => list.forEach(w => out.add(`word|${nameKey(name)}|${nameKey(w)}`));
  const item = (l: string) => { const x = libraryNamed(library, l); if (x) out.add(`entry|${x.label}`); };
  for (const s of g.steps) {
    if ((s.level ?? 1) > level) continue;
    Object.values(s.entries ?? {}).flat().forEach(item);
    for (const [k, v] of Object.entries(s.add ?? {})) text(k, words(fill(v)));
    for (const [k, v] of Object.entries(s.set ?? {})) out.add(`set|${k}|${fill(v)}`);
    for (const name of s.check ?? []) { const m = /^(.*\S)\s*\(([^()]+)\)$/.exec(name); if (m && !named(sheet, name)) box(m[1]!, m[2]); else box(name); }
    for (const p of s.pick ?? []) for (const x of entry.picks?.[pickKey(s.level ?? 1, p)] ?? []) {
      if (p.does === "box") box(x, p.to); else if (p.does === "word") text(p.to ?? "", [x]); else if (p.does !== "number") item(x);
    }
  }
  return out;
}
/** The entry taken out with all it brought (and what that brought), but for what another entry brings too. */
export function takeBack(sheet: EditedSheet, library: readonly LibraryAction[], id: string): Change {
  const out: Change = {}, going = new Map<string, EditedEntry>(), mine = new Set<string>(), every = all(sheet);
  const itemOf = ({ e, s }: (typeof every)[number]) => libraryNamed(library, e.from ?? e.label, s.kind);
  const start = every.find(x => x.e.id === id)?.e;
  if (!start) return out;
  const visit = (e: EditedEntry) => {
    if (going.has(e.id)) return;
    going.set(e.id, e);
    const g = every.filter(x => x.e.id === e.id).map(x => grantsAt(library, x.e, x.s.kind))[0];
    if (!g) return;
    for (const k of given(sheet, library, e, g)) {
      mine.add(k);
      if (k.startsWith("entry|")) for (const x of every) if (itemOf(x)?.label === k.slice(6)) visit(x.e);
    }
  };
  visit(start);
  const kept = new Set<string>();
  for (const { e, s } of every) { const g = going.has(e.id) ? undefined : grantsAt(library, e, s.kind); if (g) for (const k of given(sheet, library, e, g)) kept.add(k); }
  for (const x of every) if (going.has(x.e.id) && (x.e.id === id || !kept.has(`entry|${itemOf(x)?.label}`))) out[`${x.e.id}|gone`] = true;
  const less = new Map<string, Set<string>>();
  for (const k of mine) {
    if (kept.has(k)) continue;
    const [what, name = "", v = ""] = k.split("|");
    if (what === "box") out[k.slice(4)] = false;
    if (what === "word") less.set(name, (less.get(name) ?? new Set()).add(v));
    if (what === "set") {
      const place = placeOf(sheet, name);
      if (place && String(place.formula ?? place.now ?? "") === v) out[place.key] = null;
    }
  }
  for (const [name, gone] of less) { const place = placeOf(sheet, name); if (place) out[place.key] = words(String(place.now ?? "")).filter(w => !gone.has(nameKey(w))).join(", "); }
  const g = every.filter(x => x.e.id === id).map(x => grantsAt(library, x.e, x.s.kind))[0], total = g?.per ? named(sheet, g.per) : undefined;
  if (g && total && !total.formulas?.value) {
    const rest = siblings(sheet, library, g, id).reduce((n, o) => n + (levelIn(o) || 1), 0);
    out[`${total.id}|value`] = rest ? String(rest) : null;
  }
  return out;
}

/** Whether creating a character has begun: something of a step's sort is on the sheet. */
export const begun = (sheet: EditedSheet, library: readonly LibraryAction[], creation: readonly CreationStep[]) => creation.some(c => c.sort && ofSort(sheet, library, c.sort).length > 0);
/** The sheet's entries of that sort. */
export const ofSort = (sheet: EditedSheet, library: readonly LibraryAction[], sort: string) =>
  all(sheet).filter(({ e, s }) => e.from && nameKey(libraryNamed(library, e.from, s.kind)?.sort ?? "") === nameKey(sort)).map(({ e, s }) => ({ e, kind: s.kind }));
