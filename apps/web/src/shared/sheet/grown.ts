// grown.ts — a file that says it's `made` as one is here (a converter's, from another app) holds only what the player chose: base
// scores, race, classes and levels, powers. What the system says those give (LibraryAction.grants) is added once, as on a character
// made here: everything of the levels it has, in the file's order. It's worked out each time and never written, under the character's
// own changes, so a corrected system file is followed.
import type { LibraryAction, SheetValue, SheetValues } from "@criticaltable/shared";
import { grantsChange, grantsOf, levelOf } from "./grants";
import { nameKey } from "./formula";
import type { JsonSheet, SheetRules } from "./json";
import { edited, libraryNamed } from "./jsonEdits";

type Rules = SheetRules & { library: LibraryAction[] };
const ROUNDS = 200;                                              // entries looked at, for a system whose entries give each other

/** The new entries' keys by their names, the same every time: the character's changes hang on them. */
function steady(change: Record<string, SheetValue | null>, had: SheetValues): SheetValues {
  const ids = new Map<string, string>(), out: SheetValues = {};
  for (const k of Object.keys(change)) {
    if (!k.endsWith("|new")) continue;
    const id = k.slice(0, -"|new".length), label = String(change[`${id}|label`] ?? "");
    const base = `${id.slice(0, id.lastIndexOf("/+"))}/+0${nameKey(label, true).replace(/[^\p{L}\p{N}]+/gu, "-")}`;
    let key = base;
    for (let n = 2; `${key}|new` in had || [...ids.values()].includes(key); n++) key = `${base}-${n}`;
    ids.set(id, key);
  }
  for (const [k, v] of Object.entries(change)) {
    if (v === null) continue;
    const i = k.lastIndexOf("/+"), end = i < 0 ? -1 : k.indexOf("|", i), id = end < 0 ? undefined : ids.get(k.slice(0, end));
    out[id ? id + k.slice(end) : k] = v;
  }
  return out;
}

const kept = new WeakMap<JsonSheet, { rules: LibraryAction[]; values: SheetValues }>();
/** What the system adds to that file, as changes to it. */
export function grownValues(sheet: JsonSheet, rules: Rules): SheetValues {
  const was = kept.get(sheet);
  if (was?.rules === rules.library) return was.values;
  let values: SheetValues = {};
  const done = new Set<string>();
  for (let round = 0; round < ROUNDS; round++) {
    const now = edited(sheet, values, rules);
    const next = now.sections.flatMap(s => s.entries.map(e => ({ e, grants: e.from && !done.has(e.id) ? libraryNamed(rules.library, e.from, s.kind)?.grants : undefined }))).find(x => x.grants);
    if (!next) break;
    const { e, grants } = next, level = levelOf(now, rules.library, grants!, e);
    done.add(e.id);
    values = { ...values, ...steady(grantsChange(now, rules.library, grants!, e, grantsOf(now, rules.library, grants!, e, level, true), level), values) };
  }
  kept.set(sheet, { rules: rules.library, values });
  return values;
}
