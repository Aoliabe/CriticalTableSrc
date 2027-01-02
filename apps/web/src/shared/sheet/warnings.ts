// warnings.ts — what a sheet's file says that the app doesn't read: a misspelled field ("treat"), a value of the wrong shape, a
// field that only attacks have. cleanSheet leaves those out without a word; this says so to who wrote the file. Pure: no screen.
import { SECTION_LOOK_KEYS, SHEET_LOOK_KEYS } from "./look";
import { STEP_KINDS } from "./action";
import { FIELD_TYPES, parseSheetJson, type JsonSheet } from "./json";
import { nameKey } from "./formula";

/** `why`: not a field (`meant`: the one it looks like); a value that couldn't be read; only for attacks; not a column of its section. */
export type SheetWarning = { at: string; field: string; why: "unknown" | "unread" | "attack" | "column"; meant?: string };
export const MAX_WARNINGS = 100;

const words = (s: string) => s.split(" ");
const SHEET = words("format name system portrait notes look sections made creation");
const SECTION = words("title entries columns fields labels addable kind tab look totals");
const COLUMN = words("name type options total list formula blank row");
const ATTACK = words("test hurts type critType critDamage tags pierce defense effects remove turn");
const ENTRY = [...words("label value roll kind damage threat times max text source use action from passive parts cost check on mods pin picks say cells formulas cellFormulas"), ...ATTACK];
const PART = words("label value of formula check on");
const ACTION = words("kind fields resist resisted degrees hold whenHit cost upkeep uses steps options circle tags activation range target area duration");
const STEP = words("do formula dice hit hitFormula extra extraFormula extraType type defense vs effect critEffect critType critDamage critFormula tags pierce pierceFormula resource remove save label");
const OPTION = words("name cost dice perDie dc step fields costs max text effects resisted");
const PASSIVE = words("kind field is label step dice perDie dc cost say changes group one fields");
/** Other words people try, and the field that holds it. */
const TRIED: Record<string, string> = { notes: "text", note: "text", description: "text", desc: "text", about: "text", name: "label", title: "label", bonus: "roll", hit: "roll",
  crit: "threat", critical: "threat", multiplier: "times", costs: "cost", resource: "cost", maximum: "max", dmg: "damage" };

/** How many letters to change, add, take or swap to make one word the other. */
function apart(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
  }
  return d[a.length]![b.length]!;
}
function meant(key: string, known: readonly string[]): string | undefined {
  const k = key.toLowerCase(), tried = TRIED[k];
  if (tried && known.includes(tried)) return tried;
  const near = known.map(x => [apart(k, x.toLowerCase()), x] as const).sort((a, b) => a[0] - b[0])[0];
  return near && near[0] <= (k.length > 5 ? 2 : 1) ? near[1] : undefined;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** Says something: not empty, off or null. */
const says = (v: unknown) => v !== undefined && v !== null && v !== false && v !== "" && !(typeof v === "string" && !v.trim()) && !(Array.isArray(v) && !v.length) && !(isObj(v) && !Object.keys(v).length);
/** A note to oneself: "_why", "$schema", "//". */
const isComment = (k: string) => /^(_|\$|\/\/)/.test(k);

/** What of a sheet's file wasn't read, in its order; nothing for one that isn't a sheet (parseSheetJson says that). */
export function sheetWarnings(text: string): SheetWarning[] {
  let raw: unknown, sheet: JsonSheet;
  try { raw = JSON.parse(text); sheet = parseSheetJson(text); } catch { return []; }
  const out: SheetWarning[] = [];
  const say = (at: string, field: string, why: SheetWarning["why"], like?: string) => { if (out.length < MAX_WARNINGS) out.push({ at, field, why, ...(like ? { meant: like } : {}) }); };
  const strange = (at: string, o: unknown, known: readonly string[]) => {
    if (isObj(o)) for (const k of Object.keys(o)) if (!known.includes(k) && !isComment(k)) say(at, k, "unknown", meant(k, known));
  };
  const unread = (at: string, o: Obj, got: Obj, keys: readonly string[], as: Record<string, string> = {}) => {
    for (const k of keys) if (says(o[k]) && !says(got[k]) && got[k] !== 0 && !says(got[as[k] ?? k])) say(at, k, "unread");
  };
  const short = (at: string, o: Obj, got: Obj, k: string) => {
    if (says(o[k]) && (!Array.isArray(o[k]) || o[k].length !== listOf(got[k]).length)) say(at, k, "unread");
  };

  const top = raw as Obj;
  strange("", top, SHEET);
  strange("look", top.look, SHEET_LOOK_KEYS);
  if (top.sections !== undefined && !Array.isArray(top.sections)) say("", "sections", "unread");
  listOf(top.sections).filter(isObj).forEach((s, i) => {
    const got = sheet.sections[i], name = typeof s.title === "string" && s.title.trim() ? s.title.trim() : `#${i + 1}`;
    if (!got) return say(name, "sections", "unread");                       // past the most a sheet has
    strange(name, s, SECTION);
    strange(`${name} › look`, s.look, SECTION_LOOK_KEYS);
    for (const f of listOf(s.fields)) {
      const of = isObj(f) && typeof f.name === "string" ? f.name : "";
      strange(`${name} › ${of || "fields"}`, f, COLUMN);
      if (!isObj(f) || !got.fields?.some(x => nameKey(x.name) === nameKey(of))) say(name, of || "fields", "unread");
      else if (f.type !== undefined && !FIELD_TYPES.includes(f.type as never)) say(`${name} › ${of}`, "type", "unread");
    }
    if (s.entries !== undefined && !Array.isArray(s.entries)) say(name, "entries", "unread");
    let n = 0;
    listOf(s.entries).forEach((e, j) => {
      const label = isObj(e) ? String(e.label ?? "").trim() : "";
      const at = `${name} › ${label || `#${j + 1}`}`, kept = label ? got.entries[n++] as unknown as Obj | undefined : undefined;
      if (isObj(e)) strange(at, e, ENTRY);
      if (!isObj(e) || !kept) return say(at, label ? "entries" : "label", "unread");
      entry(at, e, kept, got.fields?.map(f => f.name) ?? [], !!got.kind);
    });
  });
  return out;

  function entry(at: string, e: Obj, got: Obj, columns: string[], kind: boolean) {
    const formulas = (got.formulas ?? {}) as Obj, all: Obj = { ...got, ...formulas }, attack = got.kind === "attack";
    unread(at, e, all, ["value", "roll", "kind", "damage", "threat", "times", "max", "use", "passive", "picks"]);
    for (const k of ATTACK) {
      if (!says(e[k]) && !((k === "test" || k === "hurts") && e[k] === false)) continue;
      if (!attack) say(at, k, "attack");
      else if (k !== "test" && k !== "hurts" && !says(all[k])) say(at, k, "unread");
    }
    for (const k of ["cost", "parts", "mods"]) short(at, e, got, k);
    if (attack) short(at, e, got, "effects");
    for (const p of listOf(e.parts)) strange(`${at} › parts`, p, PART);
    for (const c of listOf(e.cost)) strange(`${at} › cost`, c, ["resource", "value", "each"]);
    strange(`${at} › passive`, e.passive, PASSIVE);
    if (isObj(e.cells)) for (const [k, v] of Object.entries(e.cells)) {
      const col = columns.find(c => nameKey(c) === nameKey(k));
      if (!col) { if (!kind) say(at, k, "column", meant(k, columns)); }     // a kind's columns are its table's
      else if (says(v) && !says((got.cells as Obj | undefined)?.[col]) && (got.cells as Obj | undefined)?.[col] !== 0 && !(got.cellFormulas as Obj | undefined)?.[col] && !kind) say(at, k, "unread");
    }
    if (isObj(e.action)) action(`${at} › action`, e.action, (got.action ?? {}) as Obj);
    else if (says(e.action)) say(at, "action", "unread");
  }

  function action(at: string, a: Obj, got: Obj) {
    strange(at, a, ACTION);
    unread(at, a, got, ["resist", "whenHit", "uses"]);
    for (const k of ["cost", "upkeep", "degrees", "options"]) short(at, a, got, k);
    for (const o of listOf(a.options)) strange(`${at} › options`, o, OPTION);
    const steps = listOf(got.steps) as Obj[];
    let n = 0;
    listOf(a.steps).forEach((s, i) => {
      const here = `${at} › steps #${i + 1}`;
      if (!isObj(s)) return say(at, "steps", "unread");
      strange(here, s, STEP);
      if (!STEP_KINDS.includes(s.do as never)) return say(here, "do", "unread");
      if (s.do === "say" && !says(s.label)) return say(here, "label", "unread");
      const kept = steps[n++];
      if (!kept) return say(at, "steps", "unread");
      unread(here, s, kept, STEP.filter(k => k !== "save"), { dice: "formula", hit: "hitFormula", extra: "extraFormula", critDamage: "critFormula", pierce: "pierceFormula" });
    });
  }
}
