// mods.ts — what's put on an entry of a sheet (an enchantment on a sword, an improvement on an armor): the system's saved actions
// of the kinds its own kind takes (ActionKind.mods). A mod's passive works on its entry alone: `fields` ("Defesa": "+1") changes its
// fields; `dice`, `dc`, `cost` and `say` its action; `changes` the sheet's numbers, while the entry counts. Without one it's only
// words. The entry stays as it's written: json.ts puts the mods in on the sheet as it's played (liveSheet).
import { actionKind, type ActionRules, type LibraryAction } from "@criticaltable/shared";
import { cleanPassive, type Passive } from "./action";
import { stepsIn, steppedDice } from "./dieSteps";
import { calc, formulaLike, nameKey, num, sumHasDice, sumText } from "./formula";
import type { JsonEntry, JsonSection } from "./json";

export type EntryMod = { label: string; text?: string; passive?: Passive };
export const MAX_MODS = 12;

/** An entry's mods as written: names, or objects with what they do; one of each name. */
export function cleanMods(raw: unknown): EntryMod[] {
  const out: EntryMod[] = [];
  for (const m of Array.isArray(raw) ? raw : []) {
    const label = (typeof m === "string" ? m : typeof m?.label === "string" ? m.label : "").trim().slice(0, 80);
    if (!label || out.length >= MAX_MODS || out.some(x => nameKey(x.label) === nameKey(label))) continue;
    const text = typeof m?.text === "string" ? m.text.trim().slice(0, 4000) : "", passive = cleanPassive(m?.passive);
    out.push({ label, ...(text ? { text } : {}), ...(passive ? { passive } : {}) });
  }
  return out;
}

const DICE = /\d*d\d/i, SIGNED = /^\s*[+-]/;
/** A field with a mod's change made: "+1" added (to a formula too), "+1d6" joined to its dice, "2" in its place. */
export function modded(now: string | number | undefined, change: string): string | number {
  const by = change.trim();
  if (!SIGNED.test(by)) return num(by) ?? by;
  const n = num(by.replace(/\s+/g, "")), was = now === undefined || String(now).trim() === "" ? 0 : num(now);
  if (n !== undefined && was !== undefined) return Math.round((was + n) * 100) / 100;
  const more = by.replace(/\s+/g, "");
  if (was === 0) return more.replace(/^\+/, "");
  const old = String(now).trim();
  if (formulaLike(old)) return `=(${old.replace(/^=\s*/, "")})${more}`;
  return was !== undefined || DICE.test(old) ? `${old}${more}` : now!;       // words stay as they are
}

/** A change that names its own field ("=max(0,%Penalidade-1)") means what it was: put in its place, and worked out when nothing
 *  else is named. */
function ownField(name: string, was: string | number | undefined, change: string): string {
  if (!/^\s*=/.test(change)) return change;
  const old = String(was ?? "").trim().replace(/^=\s*/, "") || "0";
  const text = change.replace(/%[{"“]\s*([^{}"“”%]{1,80}?)\s*[}"”]|%([\p{L}\p{N}_]{1,80})/gu, (all, a?: string, b?: string) => (nameKey(a ?? b!) === nameKey(name) ? `(${old})` : all));
  if (text === change || text.includes("%")) return text;
  try {
    const n = calc(text, () => 0), out = sumHasDice(n) ? sumText(n) : String(Math.round(n.k * 100) / 100);
    return out.startsWith("-") ? `=${out}` : out;                             // "-1" alone would be added
  } catch { return old; }
}

/** The mods' changes put in the entry's fields (its action's, in a kind's section; its columns' numbers elsewhere), once. */
export function applyMods(e: JsonEntry, s: Pick<JsonSection, "fields" | "kind">) {
  if (!e.mods?.some(m => m.passive?.fields) || e.action?.modded) return;
  const written: Record<string, string | number> = {}, steps: Record<string, number> = {};
  const ladder = (name: string) => Object.entries(e.action?.ladders ?? {}).find(([x]) => nameKey(x) === nameKey(name))?.[1];
  const column = (name: string) => s.fields?.find(f => nameKey(f.name) === nameKey(name));
  for (const m of e.mods) for (const [name, change] of Object.entries(m.passive?.fields ?? {})) {
    const f = column(name);
    if (f && (f.type === "check" || f.type === "choice" || f.formula)) continue;
    if (s.kind && e.action) {
      const k = Object.keys(e.action.fields ?? {}).find(x => nameKey(x) === nameKey(name)) ?? f?.name;
      if (k === undefined) continue;                                          // it has no such field
      const was = e.action.fields?.[k], by = ladder(k) && stepsIn(change);
      if (by !== undefined) { steps[k] = (steps[k] ?? 0) + by; continue; }     // its dice move, once every other change is in
      written[f?.name ?? k] ??= was ?? "";
      e.action.fields = { ...e.action.fields, [k]: modded(was, ownField(k, was, change)) };
    } else if (f?.type === "number") {
      const was = e.cellFormulas?.[f.name] ?? (e.cells?.[f.name] as string | number | undefined), now = modded(was, ownField(f.name, was, change));
      written[f.name] ??= was ?? "";
      if (formulaLike(now)) e.cellFormulas = { ...e.cellFormulas, [f.name]: String(now) };
      else { e.cells = { ...e.cells, [f.name]: now }; if (e.cellFormulas) delete e.cellFormulas[f.name]; }
    }
  }
  for (const [k, by] of Object.entries(steps)) {
    const from = e.action!.fields?.[k];
    if (from === undefined || !by) continue;
    const now = steppedDice(from, by, ladder(k)!);
    e.action!.moved = { ...e.action!.moved, [k]: { from, by } };
    if (now === from) continue;
    written[column(k)?.name ?? k] ??= from;
    e.action!.fields = { ...e.action!.fields, [k]: now };
  }
  if (e.action) e.action.modded = true;
  if (Object.keys(written).length) e.written = written;
}

/** The mods that change the sheet's numbers, each as a power of its own: it counts while its entry does, and the names in it are
 *  the entry's fields first. */
export const modPowers = (e: JsonEntry): JsonEntry[] => (e.mods ?? []).flatMap(m => (m.passive?.changes
  ? [{ label: `${e.label}: ${m.label}`, passive: m.passive, ...(e.check ? { check: true, on: !!e.on } : {}), ...(e.action ? { action: e.action } : {}), ...(e.cells ? { cells: e.cells } : {}) }] : []));

const words = (v: unknown) => String(v ?? "").split(",").map(x => nameKey(x.trim(), true)).filter(Boolean);
/** The system's saved actions that may go on this entry: those its kind's `mods` name. */
export function modsFor(rules: Pick<ActionRules, "kinds"> & { library?: LibraryAction[] }, kind: string | undefined, e: Pick<JsonEntry, "action" | "cells">): LibraryAction[] {
  const takes = kind ? actionKind(rules, kind)?.mods : undefined;
  if (!takes?.length || !rules.library?.length) return [];
  const field = (all: Record<string, unknown> | undefined, name: string) => { const k = Object.keys(all ?? {}).find(x => nameKey(x, true) === nameKey(name, true)); return k === undefined ? undefined : all![k]; };
  const wants = takes.map(t => ({ ...t, of: t.is ? t.is.split(",").flatMap(w => { const m = /^\s*%\{?([^{}]+?)\}?\s*$/.exec(w); return words(m ? field(e.action?.fields, m[1]!) ?? field(e.cells, m[1]!) : w); }) : undefined }));
  return rules.library.filter(x => wants.some(t => typeof x.action.kind === "string" && nameKey(x.action.kind) === nameKey(t.kind)
    && (!t.field || !t.of || words(field(x.action.fields as Record<string, unknown> | undefined, t.field)).some(w => t.of!.includes(w)))));
}
/** Whether entries of this kind take mods at all. */
export const takesMods = (rules: Pick<ActionRules, "kinds">, kind: string | undefined) => !!kind && !!actionKind(rules, kind)?.mods?.length;

/** Mods by name, with what the system says each does (one it doesn't know keeps what the sheet says of it). */
export function resolveMods(mods: EntryMod[], rules: Pick<ActionRules, "kinds"> & { library?: LibraryAction[] } | undefined, kind: string | undefined): EntryMod[] {
  const kinds = rules && kind ? actionKind(rules, kind)?.mods?.map(m => nameKey(m.kind)) : undefined;
  if (!kinds?.length || !rules!.library?.length) return mods;
  return mods.map(m => {
    const x = rules!.library!.find(l => nameKey(l.label) === nameKey(m.label) && typeof l.action.kind === "string" && kinds.includes(nameKey(l.action.kind)));
    const passive = x && cleanPassive(x.passive);
    return x ? { label: x.label, ...(x.text ? { text: x.text } : {}), ...(passive ? { passive } : {}) } : m;
  });
}
