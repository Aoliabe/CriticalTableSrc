// actionLibrary.ts — actions taken into the game's list (`actions.library`) from a file: a system file (its actions.library),
// a JSON sheet (each entry with an `action`, and the rows of its kind sections), a list of them, or what "Copy as sheet entry" gives (one entry or several).
// Used by the list's importer (sessionSrc/panels/master/ActionsSection.tsx).
import { ACTION_RULES, cleanActionRules, cleanGrants, type LibraryAction } from "@criticaltable/shared";
import { cleanPassive, cleanAction } from "./action";

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Every action found in the file's JSON, in order; throws when it isn't JSON. Ones of the same name: the last wins. */
export function actionsInJson(text: string): LibraryAction[] {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("json"); }
  const found: LibraryAction[] = [];
  const take = (label: unknown, body: unknown, words: unknown, gives?: unknown, brings?: unknown, is?: unknown) => {
    const passive = cleanPassive(gives), action = cleanAction(body) ?? (passive ? {} : undefined), name = typeof label === "string" ? label.trim() : "";
    if (!action || !name) return;
    const grants = cleanGrants(brings);
    found.push({ label: name, ...(typeof words === "string" && words.trim() ? { text: words.trim() } : {}), ...(typeof is === "string" && is.trim() ? { sort: is.trim() } : {}), action: action as unknown as Record<string, unknown>, ...(passive ? { passive } : {}), ...(grants ? { grants } : {}) });
  };
  const walk = (v: unknown, depth: number, kind = ""): void => {
    if (depth > 4) return;
    if (Array.isArray(v)) return v.forEach(x => walk(x, depth + 1, kind));
    if (!isObject(v)) return;
    if (isObject(v.actions)) return walk(v.actions, depth + 1);              // a system file
    if (Array.isArray(v.library)) return walk(v.library, depth + 1);         // its actions block
    if (Array.isArray(v.sections)) return v.sections.forEach(s => isObject(s) && walk(s.entries, depth + 1, typeof s.kind === "string" ? s.kind : ""));   // a sheet
    // a row of a kind's section (spells): its cells are the action's fields, the section's kind its kind
    if (kind && isObject(v.cells)) {
      const own = isObject(v.action) ? v.action : {}, fields = { ...(isObject(own.fields) ? own.fields : {}) };
      for (const [k, x] of Object.entries(v.cells)) if (typeof x === "string" || typeof x === "number") fields[k] = x;
      return take(v.label ?? v.name, { ...own, kind: own.kind || kind, fields, steps: own.steps ?? [] }, v.text, v.passive);
    }
    if ("action" in v || "passive" in v) take(v.label ?? v.name, v.action, v.text, v.passive, v.grants, v.sort);            // a library item or a sheet entry
  };
  walk(raw, 0);
  const last = new Map<string, LibraryAction>();
  for (const x of found) { last.delete(x.label.toLowerCase()); last.set(x.label.toLowerCase(), x); }
  return [...last.values()];
}

/** The list with these taken in: one of the same name (any case) is replaced where it stands, the rest added at the end
 *  while there's room. */
export function mergeLibrary(had: LibraryAction[], add: LibraryAction[]) {
  const list = [...had];
  const fit = cleanActionRules({ library: add }).library;
  let added = 0, replaced = 0, left = add.length - fit.length;     // too big to keep, or more than the list holds
  for (const x of fit) {
    const at = list.findIndex(y => y.label.toLowerCase() === x.label.toLowerCase());
    if (at >= 0) { list[at] = x; replaced++; }
    else if (list.length < ACTION_RULES.library) { list.push(x); added++; }
    else left++;
  }
  return { list, added, replaced, left };
}
