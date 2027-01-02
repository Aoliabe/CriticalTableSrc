// json.ts — a character sheet written as JSON (format "criticaltable-sheet"), in place of a PDF. Made of sections of entries;
// an entry is a line of text, a number, something to roll, an attack, or a resource the token tracks (HP…). How to write one:
// docs/character-sheet-json.md. Nothing here knows of the table.
import { givenTwice } from "../effectMods";
import { cleanCreation, cleanWords, LIMITS, actionKind, actionList, cleanEffectCosts, type ActionRules, type CreationStep, type EffectCost, type KindMods, type Resource, type ResourceValue } from "@criticaltable/shared";
import type { AttackSetup, Rollable, SheetEffect, SheetField } from "./types";
import { FormulaError, calc, fixedOf, formulaLike, nameKey, num, sumHasDice, sumText, type FormulaWhy } from "./formula";
import { countedChanges, makeChange, ownText, targetsOf, workChange, type ChangePart, type ChangeWrong, type PassiveChange } from "./changes";
import { cleanSectionLook, cleanSheetLook, type SectionLook, type SheetLook } from "./look";
import { applyMods, cleanMods, modPowers, type EntryMod } from "./mods";
import { TIGHT, tight, actionLookup, cleanAction, costResource, critText, isCritDice, pierceOf, formulaNotes, withDiceFields, cleanPassive, kindFilled, workCosts, workFields, workOptions, workPassives, type Action, type ActionStep, type Passive } from "./action";

export const SHEET_FORMAT = "criticaltable-sheet";

export type JsonEntry = AttackSetup & {
  label: string;
  /** what's written: "Chaotic good", 16, "+3" */
  value?: string | number;
  /** something to roll when it's clicked: "1d20+5", "+5" (the table's main dice), "2d6+1" */
  roll?: string;
  /** clicked, it's said in the chat (its value, roll and text) instead of rolled: the sheet's choice, not the table's guess */
  say?: boolean;
  /** "initiative" puts its token in the turn order; "attack" rolls to hit, then `damage` */
  kind?: "roll" | "initiative" | "attack";
  damage?: string;
  /** an attack's critical: from this number on (20), and what it multiplies (2) */
  threat?: number;
  times?: number;
  /** a resource the token tracks, by its name on the table (HP, PM…): now and most */
  max?: number;
  /** what's written about it (a power's description, a spell's details): opens under the entry when asked */
  text?: string;
  /** where it comes from ("PHB p. 72", "Elf", "Belt of giant strength"): shown under its description */
  source?: string;
  /** what using it costs the one who rolls (its attack button or its `use`): `[{ "resource": "PM", "value": 10 }]`, as effects' costs */
  cost?: EffectCost[];
  /** a chat command its button opens the roll pop-up with, after sharing it: "/r heal 2d8+%Sabedoria", "/r atk …", "/r save …" */
  use?: string;
  /** what using it does, step by step (action.ts): takes the place of `use` when both are written */
  action?: Action;
  /** in a kind's section: the system's saved action it is, by name ("Bola de Fogo"). At a table whose system has it, its fields,
   *  steps and text take the place of the file's (a converted sheet's guesses); a table without it uses the file's */
  from?: string;
  /** what it changes while it counts (no box, or ticked): the sheet's actions, `{ "kind": "Magia", "dc": "+2" }` (action.ts), and
   *  its numbers, `{ "changes": [{ "to": "Força", "add": "+2" }] }` (changes.ts) */
  passive?: Passive;
  /** worked out: its changes that couldn't be made, and why */
  changeWrong?: ChangeWrong[];
  /** what its roll adds up from (a skill: attribute, training, others…); when given, `roll` is their sum */
  parts?: JsonPart[];
  /**
   * What's worked out from other entries (formula.ts): `value` "=10+floor(%Nível/2)+%Destreza", `roll` "+%Luta+2" or
   * "=1d20+%Luta", `damage` "1d8+%Força", `max` "=%Constituição*4", `use` "/r heal 2d8+%Sabedoria". The field itself holds what it came to.
   */
  formulas?: Partial<Record<Calculated, string>>;
  /** a formula that can't be worked out: why, and the name it stumbled on */
  wrong?: { field: Calculated; why: FormulaWhy; ref?: string };
  /** a box: turned off (an armor taken off, a spell not cast), it counts as 0 in every formula; `on` ticks it */
  check?: boolean;
  on?: boolean;
  /** kept on the token card, for quick use (a spell, a power) */
  pin?: boolean;
  /** what was chosen of what it gives (`LibraryAction.grants`), by "<level>|<title>": { "1|Subclass": ["Champion"] } */
  picks?: Record<string, string[]>;
  /** worked out: the entries its formulas name that are turned off, by label */
  offs?: string[];
  /** its section's columns (`fields`), by name: "Peso": 2, "Escola": "Evocação", "Preparada": true */
  cells?: Record<string, CellValue>;
  /** number cells written as formulas ("=%Nível+1"); `cells` holds what they came to */
  cellFormulas?: Record<string, string>;
  /** cells whose formula can't be worked out: why */
  cellWrong?: Record<string, { why: FormulaWhy; ref?: string }>;
  /** what was put on it (an enchantment, an improvement), each changing its own fields (mods.ts) */
  mods?: EntryMod[];
  /** worked out: the cells its mods changed, as they're written */
  written?: Record<string, string | number>;
};
export type CellValue = string | number | boolean;
/**
 * A section's column: every entry of the section may fill it. A `total` adds the column up (a box's counts the ticked): entries
 * turned off left out, or, "all", counted too (what an armor weighs, worn or not).
 * A choice's `list` names one of the system's lists (System -> Actions): at a table whose system has it, its options are that
 * list's; `options` are what it offers elsewhere (and a value not among them is kept as written).
 */
/**
 * A number column's `formula` works it out for each row ("=%Quantidade*%Espaços"): a name of the section's columns is that row's
 * cell (an empty one counts as its column's `blank`, 0 when not given), any other the sheet's entry.
 * `row`: a choice of the sheet's own entries ("Munição": a row of the equipment), only those it says ({}: any kind's).
 */
export type JsonField = { name: string; type: FieldType; options?: string[]; total?: boolean | "all"; list?: string; formula?: string; blank?: number; row?: Partial<KindMods> };
export const FIELD_TYPES = ["text", "number", "check", "choice"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
/** Turned off: it counts as 0 wherever it's named. */
export const isOff = (e: Pick<JsonEntry, "check" | "on">) => !!e.check && !e.on;
export type Calculated = "value" | "max" | "roll" | "damage" | "threat" | "critDamage" | "pierce" | "use";
const CALCULATED: Exclude<Calculated, "use">[] = ["value", "max", "roll", "damage", "threat", "critDamage", "pierce"];      // `use` is worked out on its own (only its dice)
/** A value is a formula when it starts with "="; a roll, damage or max also when it names an entry ("+%Luta"). */
export const isFormulaOf = (f: Calculated, v: unknown): v is string =>
  typeof v === "string" && (/^\s*=/.test(v) || (f !== "value" && v.includes("%")) || (f === "critDamage" && /[*(×]/.test(v)) || (formulaLike(v) && !v.includes("%")));
/**
 * One thing a total adds: a number, or the number of another entry (`of`: its label, "Destreza"); `check` makes it a box that
 * counts only when ticked (`on`). A number may be a formula ("=floor(%Nível/2)"): `formula` holds it, `value` what it came to.
 */
export type JsonPart = {
  label: string; value?: number; of?: string; check?: boolean; on?: boolean;
  formula?: string; wrong?: { why: FormulaWhy; ref?: string };
};
/** A part's number written as a formula: "=…", or one naming an entry ("+%Nível"). */
const isPartFormula = formulaLike;
/** `totals`: worked out, each total column's sum. */
/** The usual fields a section may name its own way ("roll" shown as "Bônus"): only the words change, the field (and `/r atk`) stays. */
export const LABELED = ["value", "max", "roll", "damage", "use"] as const;
export type Labeled = (typeof LABELED)[number];
/**
 * `addable`: players may add and remove its entries (a list: inventory, spells). When no section of a sheet says so, all may.
 * `kind`: its entries are actions of this kind of the system's ("Magia"): its columns (but boxes) are their action's fields, and
 * at a table whose system has the kind, its fields join the columns and it gives what an action of it lacks (defaults, costs).
 */
export type JsonSection = {
  title: string; entries: JsonEntry[]; columns?: number; fields?: JsonField[]; labels?: Partial<Record<Labeled, string>>; addable?: boolean;
  kind?: string;
  /** the sheet's tab it's on (ui/sheets/SheetTabs.tsx); none: seen on every tab */
  tab?: string;
  /** how it looks, where it differs from the sheet's */
  look?: SectionLook;
  totals?: Record<string, number>;
};
/** What a sheet takes of its table's system: the kinds and lists of its actions. */
export type SheetRules = Pick<ActionRules, "lists" | "kinds">;
/** Whether players may add and remove entries in this section: the sheet's marked sections only, or all when none is marked. */
export const canGrow = (sheet: { sections: { addable?: boolean }[] }, s: { addable?: boolean }) =>
  sheet.sections.some(x => x.addable) ? !!s.addable : true;
export type JsonSheet = { name: string; system?: string; portrait?: string; notes?: string; look?: SheetLook; sections: JsonSection[];
  /** it holds only what the player chose, as one made here: the system's saved actions add their numbers and abilities (grown.ts) */ made?: boolean;
  /** the steps of creating a character on it, in place of its system's (creation.ts) */ creation?: CreationStep[];
  /** only while it's in play, never written: what it doesn't list and the system says how to roll (`withMissing`) */ missing?: JsonEntry[] };

/** The longest a sheet's notes may be. */
export const SHEET_NOTES = 20000;
const LIMIT = { sections: 50, entries: 300, text: 2000, about: 4000, label: 80, roll: 60, parts: 12, part: 24, formula: 300, fields: 20, field: 24, options: 20, option: 40, cell: 200 };
const DICE = /^([+-]\d{1,3}|\d{0,3}d\d{1,4}(\s*[+-]\s*(\d{1,4}|\d{0,3}d\d{1,4}))*)$/i;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" && isFinite(v) ? String(v) : "");

/** Reads and checks a sheet; what doesn't fit is left out, a file that isn't one is refused. */
export function parseSheetJson(text: string): JsonSheet {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new Error("This isn't JSON"); }
  if (!raw || typeof raw !== "object" || raw.format !== SHEET_FORMAT) throw new Error(`This isn't a sheet: "format" must be "${SHEET_FORMAT}"`);
  return cleanSheet(raw);
}

export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
/** The first entry with this label, anywhere on the sheet. */
export const entryNamed = (sheet: JsonSheet, label: string) => {
  for (const s of sheet.sections) for (const e of s.entries) if (e.label === label) return e;
  return undefined;
};
/** What a part adds now: another entry's number, or nothing when it's an unticked box. */
export function partValue(sheet: JsonSheet, p: JsonPart): number {
  if (p.check && !p.on) return 0;
  if (p.of) { const e = entryNamed(sheet, p.of); return e && !isOff(e) ? num(e.value) ?? num(e.roll) ?? 0 : 0; }
  return p.value ?? 0;
}

/** What was chosen of what an entry gives. */
export function cleanPicks(raw: unknown): Record<string, string[]> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const all = Object.entries(raw).slice(0, 200).flatMap(([k, x]) => (Array.isArray(x) ? [[k, x.filter((o): o is string => typeof o === "string").slice(0, 50)] as const] : []));
  return all.length ? Object.fromEntries(all) : undefined;
}

/** A sheet object as it's checked (`format` aside): what doesn't fit is left out, totals made of parts are added up.
 *  `rules`: the table's system, for the sections of an action kind and the columns linked to its lists. */
export function cleanSheet(raw: any, rules?: SheetRules): JsonSheet {
  const sections: JsonSection[] = [];
  let entries = 0;
  for (const s of Array.isArray(raw.sections) ? raw.sections.slice(0, LIMIT.sections) : []) {
    if (!s || typeof s !== "object") continue;
    const kind = str(s.kind, LIMIT.label);
    const fields = sectionFields(cleanFields(s.fields), kind, rules), boxed = !!kind && !!rules && !!actionKind(rules, kind)?.check;
    const list: JsonEntry[] = [];
    for (const e of Array.isArray(s.entries) ? s.entries : []) {
      if (!e || typeof e !== "object" || entries >= LIMIT.entries) continue;
      const label = str(e.label, LIMIT.label);
      if (!label) continue;
      const out: JsonEntry = { label };
      const formulas: Partial<Record<Calculated, string>> = {};
      for (const f of CALCULATED) {
        const raw = e.formulas?.[f] ?? e[f];                      // a sheet read again (with a change) keeps its formulas
        if (isFormulaOf(f, raw) && raw.trim()) formulas[f] = raw.trim().slice(0, LIMIT.formula);
      }
      if (Object.keys(formulas).length) out.formulas = formulas;
      const value = typeof e.value === "number" && isFinite(e.value) ? e.value : str(e.value, LIMIT.text);
      if (value !== "" && !formulas.value) out.value = value;
      const roll = str(e.roll, LIMIT.roll).replace(TIGHT, tight);
      if (roll && DICE.test(roll) && !formulas.roll) out.roll = roll;
      if (e.kind === "initiative" || e.kind === "attack") out.kind = e.kind;
      const damage = str(e.damage, LIMIT.roll).replace(TIGHT, tight);
      if (damage && DICE.test(damage) && !formulas.damage) out.damage = damage;
      const threat = num(e.threat), times = num(e.times), max = num(e.max);
      if (threat !== undefined && threat >= 2 && threat <= 100 && !formulas.threat) out.threat = Math.round(threat);
      if (times !== undefined && times >= 1 && times <= 10) out.times = Math.round(times);
      if (max !== undefined && !formulas.max) out.max = max;
      const about = str(e.text, LIMIT.about);
      if (about) out.text = about;
      const source = str(e.source, LIMIT.label);
      if (source) out.source = source;
      const use = str(e.formulas?.use ?? e.use, LIMIT.formula).replace(/\s+/g, " ");
      if (useParts(use)) { if (use.includes("%")) out.formulas = { ...out.formulas, use }; else out.use = use; }
      const action = cleanAction(e.action);
      if (action) out.action = action;
      const from = kind ? str(e.from, LIMIT.label) : "";
      if (from) out.from = from;
      const passive = cleanPassive(e.passive);
      if (passive) out.passive = passive;
      const parts: JsonPart[] = [];
      for (const p of Array.isArray(e.parts) ? e.parts.slice(0, LIMIT.parts) : []) {
        if (!p || typeof p !== "object") continue;
        const part: JsonPart = { label: str(p.label, LIMIT.part) };
        const v = num(p.value), of = str(p.of, LIMIT.label), formula = p.formula ?? p.value;
        if (of) part.of = of;
        else if (isPartFormula(formula) && formula.trim()) { part.formula = formula.trim().slice(0, LIMIT.formula); part.value = 0; }
        else part.value = v !== undefined ? Math.round(v) : 0;
        if (p.check === true) { part.check = true; part.on = p.on === true; }
        if (part.label || part.of) parts.push(part);
      }
      if (parts.length) out.parts = parts;
      const cost = cleanEffectCosts(e.cost);
      if (cost.length) out.cost = cost;
      if (out.kind === "attack") Object.assign(out, cleanSetup(e));
      if (e.check === true) { out.check = true; out.on = e.on === true; }
      else if (kind && e.check === false) out.check = false;      // said: a kind's box this one doesn't have
      else if (boxed) { out.check = true; out.on = e.on !== false; }
      const mods = cleanMods(e.mods);
      if (mods.length) out.mods = mods;
      if (e.pin === true) out.pin = true;
      const picks = cleanPicks(e.picks);
      if (picks) out.picks = picks;
      if (e.say === true && out.kind !== "attack") out.say = true;
      Object.assign(out, cleanCells(e, fields));
      if (kind) { const a = kindAction(out, fields, kind, rules); if (a) out.action = a; }
      list.push(out);
      entries++;
    }
    const columns = num(s.columns), look = cleanSectionLook(s.look), tab = str(s.tab, LIMIT.field);
    const labels: Partial<Record<Labeled, string>> = {};
    for (const k of LABELED) { const l = str(s.labels?.[k], LIMIT.field); if (l) labels[k] = l; }
    sections.push({ title: str(s.title, LIMIT.label), entries: list, ...(columns && columns >= 1 && columns <= 4 ? { columns: Math.round(columns) } : {}),
      ...(fields.length ? { fields } : {}), ...(Object.keys(labels).length ? { labels } : {}), ...(s.addable === true ? { addable: true } : {}), ...(kind ? { kind } : {}), ...(tab ? { tab } : {}), ...(look ? { look } : {}) });
  }
  const name = str(raw.name, LIMIT.label);
  if (!name) throw new Error('The sheet needs a "name"');
  const sheet: JsonSheet = { name, sections }, sheetLook = cleanSheetLook(raw.look);
  offerRows(sections);
  settle(sheet);
  const creation = cleanCreation(raw.creation);
  return { name, sections, ...(sheetLook ? { look: sheetLook } : {}), ...(str(raw.system, LIMIT.label) ? { system: str(raw.system, LIMIT.label) } : {}), ...(str(raw.notes, SHEET_NOTES) ? { notes: str(raw.notes, SHEET_NOTES) } : {}),
    ...(raw.made === true ? { made: true } : {}), ...(creation.length ? { creation } : {}) };
}

/** The columns that pick another of the sheet's entries offer what it has now, by name. */
function offerRows(sections: JsonSection[]) {
  const words = (v: unknown) => String(v ?? "").split(",").map(x => nameKey(x)).filter(Boolean);
  for (const s of sections) for (const f of s.fields ?? []) {
    const of = f.row;
    if (!of) continue;
    const labels = sections.flatMap(x => x.entries.filter(e => {
      const kind = e.action?.kind ?? x.kind;
      if (!kind || (of.kind && nameKey(kind) !== nameKey(of.kind))) return false;
      if (!of.field || !of.is) return true;
      const all: Record<string, unknown> = { ...e.cells, ...e.action?.fields }, k = Object.keys(all).find(y => nameKey(y) === nameKey(of.field!));
      return k !== undefined && words(all[k]).some(w => words(of.is).includes(w));
    }).map(e => e.label));
    f.options = [...new Set(labels)].slice(0, LIMIT.options);
  }
}

/** A section's columns as written: named once each (any case), a known type ("text" otherwise), a choice's options. */
export function cleanFields(raw: unknown): JsonField[] {
  const out: JsonField[] = [], seen = new Set<string>();
  for (const f of Array.isArray(raw) ? raw : []) {
    const name = str(f?.name, LIMIT.field), k = nameKey(name);
    if (!name || seen.has(k) || out.length >= LIMIT.fields) continue;
    seen.add(k);
    const type: FieldType = FIELD_TYPES.includes(f.type) ? f.type : "text";
    const field: JsonField = { name, type };
    if (type === "choice") {
      const options = [...new Set((Array.isArray(f.options) ? f.options : []).map((o: unknown) => str(o, LIMIT.option)).filter(Boolean))].slice(0, LIMIT.options) as string[];
      const list = str(f.list, LIMIT.field);
      const row = f.row && typeof f.row === "object" ? f.row : undefined, says = (k: keyof KindMods) => str(row?.[k], LIMIT.field);
      if (!options.length && !list && !row) continue;
      field.options = options;
      if (row) field.row = Object.fromEntries((["kind", "field", "is"] as const).flatMap(k => (says(k) ? [[k, says(k)]] : [])));
      if (list) field.list = list;
    }
    if ((type === "number" || type === "check") && (f.total === true || f.total === "all")) field.total = f.total;
    const formula = type === "number" ? str(f.formula, LIMIT.formula) : "";
    if (formula) field.formula = formula;
    if (type === "number" && num(f.blank) !== undefined && num(f.blank) !== 0) field.blank = num(f.blank)!;
    out.push(field);
  }
  return out;
}

/** An entry's cells, as its section's columns take them: what doesn't fit its column (a choice not offered…) is left out. */
function cleanCells(e: any, fields: JsonField[]): Pick<JsonEntry, "cells" | "cellFormulas"> {
  const cells: Record<string, CellValue> = {}, formulas: Record<string, string> = {};
  for (const f of fields) {
    const raw = e.cellFormulas?.[f.name] ?? e.cells?.[f.name];
    if (raw === undefined || raw === null || f.formula) continue;              // a row formula's cell is worked out
    if (f.type === "number") {
      if (isPartFormula(raw) && raw.trim()) formulas[f.name] = raw.trim().slice(0, LIMIT.formula);
      else if (num(raw) !== undefined) cells[f.name] = num(raw)!;
      else if (typeof raw === "string" && /\d*d\d/i.test(raw) && /^[\d\s+\-*/()d]+$/i.test(raw)) cells[f.name] = raw.replace(/\s+/g, "");  // dice: a kind's Dano
    } else if (f.type === "check") { if (raw === true) cells[f.name] = true; }
    else if (f.type === "choice") { const v = str(raw, LIMIT.option), o = optionOf(f, v); if (o ?? ((f.list || f.row) && v)) cells[f.name] = o ?? v; }
    else { const v = str(raw, LIMIT.cell); if (v) cells[f.name] = v; }
  }
  return { ...(Object.keys(cells).length ? { cells } : {}), ...(Object.keys(formulas).length ? { cellFormulas: formulas } : {}) };
}

/** A choice's option written any case ("padrão" is "Padrão"). */
const optionOf = (f: JsonField, v: string) => f.options?.find(o => o.toLowerCase() === v.toLowerCase());
/** A kind's field as a column: words, a number (a formula's too: "=…" makes one), or a pick of its list. */
const kindColumn = (f: ActionRules["kinds"][number]["fields"][number]): JsonField =>
  f.type === "choice" ? { name: f.name, type: "choice", options: [], ...(f.list ? { list: f.list } : {}) }
  : f.type === "row" ? { name: f.name, type: "choice", options: [], row: { ...f.of } } : { name: f.name, type: f.type === "text" ? "text" : "number" };

/**
 * A section's columns at a table with these rules: those it writes, in its order (a kind's field takes the kind's type and list),
 * then its kind's other fields; a choice linked to a list the system has offers that list's options.
 */
export function sectionFields(own: JsonField[], kind?: string, rules?: SheetRules): JsonField[] {
  const k = rules && kind ? actionKind(rules, kind) : undefined;
  const of = (f: JsonField) => k?.fields.find(x => nameKey(x.name) === nameKey(f.name));
  const out = own.map(f => {
    const d = of(f);
    if (!d || f.type === "check") return f;
    const col: JsonField = { ...kindColumn(d), name: f.name };
    if (col.type === "choice") col.options = f.options ?? [];           // its own, until the list's take their place
    if (col.type === "number" && f.total) col.total = f.total;
    if (col.type === "number" && f.formula) col.formula = f.formula;
    if (col.type === "number" && f.blank !== undefined) col.blank = f.blank;
    return col;
  });
  for (const d of k?.fields ?? []) if (!out.some(f => nameKey(f.name) === nameKey(d.name))) out.push(kindColumn(d));
  return out.map(f => {
    const list = rules && f.type === "choice" && f.list ? actionList(rules, f.list) : undefined;
    return list?.options.length ? { ...f, options: list.options.map(o => o.name) } : f;
  });
}

/** An entry of a kind's section as the action it is: its cells (but boxes) are the action's fields, the section's kind its kind
 *  when it says none; at a table whose system has the kind, it gets the kind's defaults and costs where it says nothing. */
function kindAction(e: JsonEntry, fields: JsonField[], kind: string, rules?: SheetRules): Action | undefined {
  const into: Record<string, string | number> = { ...e.action?.fields };
  for (const f of fields) {
    if (f.type === "check") continue;
    const v = e.cellFormulas?.[f.name] ?? e.cells?.[f.name];
    if (v === undefined || typeof v === "boolean") continue;
    for (const k of Object.keys(into)) if (nameKey(k) === nameKey(f.name)) delete into[k];
    into[f.name] = v;
  }
  const a = cleanAction({ ...e.action, kind: e.action?.kind || kind, fields: into, steps: e.action?.steps ?? [] });
  return a && rules ? kindFilled(a, rules) : a;
}

/** A kind's section shows its entries' action fields in its columns (formulas as they came to): kept as cells, the way any
 *  table's are shown and edited. */
function mirrorCells(e: JsonEntry, fields: JsonField[]) {
  const a = e.action;
  for (const f of fields) {
    if (f.type === "check") continue;
    if (e.cells) delete e.cells[f.name];
    if (e.cellFormulas) delete e.cellFormulas[f.name];
    if (e.cellWrong) delete e.cellWrong[f.name];
    const k = Object.keys(a?.fields ?? {}).find(x => nameKey(x) === nameKey(f.name));
    if (!a || k === undefined) continue;
    const v = a.fields![k]!;
    if (formulaLike(v)) {
      e.cellFormulas = { ...e.cellFormulas, [f.name]: v };
      const n = a.worked?.[k];
      if (n !== undefined) e.cells = { ...e.cells, [f.name]: n };
      else if (a.fieldWrong?.[k]) e.cellWrong = { ...e.cellWrong, [f.name]: a.fieldWrong[k]! };
      else e.cells = { ...e.cells, [f.name]: v };                     // dice (1d8+%STR): rolled by its step, shown as written
    } else if (f.type === "number" && num(v) !== undefined) e.cells = { ...e.cells, [f.name]: num(v)! };
    else e.cells = { ...e.cells, [f.name]: f.type === "choice" ? optionOf(f, String(v)) ?? String(v) : String(v) };
  }
  for (const k of ["cells", "cellFormulas", "cellWrong"] as const) if (e[k] && !Object.keys(e[k]!).length) delete e[k];
}

const TURNS = /^(\d{1,3}|\d{0,2}d\d{1,3}([+-]\d{1,3})?)$/i;
/** An attack's setup as written (AttackSetup): what doesn't fit is left out. */
export function cleanSetup(e: any): AttackSetup {
  const out: AttackSetup = {};
  if (e.test === false) out.test = false;
  if (e.hurts === false) out.hurts = false;
  const type = str(e.type, 40);
  if (type) out.type = type;
  const critType = str(e.critType, 40);
  if (critType) out.critType = critType;
  const critDamage = str(e.critDamage, LIMIT.roll).replace(TIGHT, tight);
  if (isCritDice(critDamage)) out.critDamage = critDamage;
  const tags = cleanWords(e.tags, LIMITS.effectName);
  if (tags.length) out.tags = tags;
  const pierce = pierceOf(e.pierce);
  if (pierce) out.pierce = pierce;
  const defense = str(e.defense, 40);
  if (defense) out.defense = defense;
  const effects: SheetEffect[] = [];
  for (const x of Array.isArray(e.effects) ? e.effects : []) {
    const name = str(typeof x === "string" ? x : x?.name, LIMIT.label), turns = str(x?.turns, 12).replace(/\s+/g, "");
    if (name && effects.length < 5) effects.push({ name, ...(TURNS.test(turns) ? { turns } : {}), ...(x?.crit === true ? { crit: true } : {}) });
  }
  if (effects.length) out.effects = effects;
  const remove = cleanWords(e.remove, LIMITS.effectName);
  if (remove.length) out.remove = remove;
  if (typeof e.turn === "string" && e.turn.trim()) out.turn = e.turn.trim().slice(0, 30);
  return out;
}

// ---------------------------------------------------------------- totals and formulas
/**
 * Entries by the names a formula may call them: their label (any case, with or without accents), and a part's short name ("DES").
 * Of two called the same, the first that holds something (an armor listed again, empty, in another section doesn't hide it).
 * An action (a power, an attack) comes after the numbers and the system's fallback of its name; `listed`: neither of those two.
 */
function namesOf(sheet: JsonSheet, listed = false): Map<string, JsonEntry> {
  const out = new Map<string, JsonEntry>(), put = (k: string, e: JsonEntry) => {
    const had = out.get(k);
    if (!had || (empty(had) && !empty(e))) out.set(k, e);
  };
  const all = sheet.sections.flatMap(s => s.entries), actions = sheet.sections.flatMap(s => s.entries.filter(e => isAction(s, e))), acts = new Set(actions);
  const numbers = all.filter(e => !acts.has(e));
  const shorts = () => {
    for (const e of all) for (const p of e.parts ?? []) {
      const to = p.of && p.label ? out.get(nameKey(p.of)) : undefined;
      if (to) { put(nameKey(p.label), to); put(nameKey(p.label, true), to); }
    }
  };
  for (const bare of [false, true]) for (const e of numbers) put(nameKey(e.label, bare), e);
  shorts();
  if (listed) return out;
  for (const bare of [false, true]) for (const e of sheet.missing ?? []) { const k = nameKey(e.label, bare); if (!out.has(k)) out.set(k, e); }
  for (const bare of [false, true]) for (const e of actions) put(nameKey(e.label, bare), e);
  shorts();                                                  // of what only an action is called
  return out;
}
/** A power, a spell, an attack: not the skill it may share its name with. An entry that rolls by itself is one of the sheet's numbers. */
const isAction = (s: JsonSection, e: JsonEntry) =>
  e.kind === "attack" || (!e.roll && !e.formulas?.roll && !e.parts?.length && (s.kind ? true : !!e.action && empty(e)));
const find = (names: Map<string, JsonEntry>, ref: string) => names.get(nameKey(ref)) ?? names.get(nameKey(ref, true));
/** The sheet with the rolls the system gives for what it doesn't list (`missingRolls`), for `liveSheet` to work out: what it lists wins. */
export function withMissing<S extends JsonSheet>(sheet: S, rolls: { name: string; formula: string }[]): S {
  if (!rolls.length) return sheet;
  const names = namesOf(sheet, true);
  const missing = rolls.filter(r => !find(names, r.name)).map((r): JsonEntry => ({ label: r.name, formulas: { roll: r.formula } }));
  return missing.length ? { ...sheet, missing } : sheet;
}
/** An entry's number: its value, or its roll's modifier ("+12"; "1d20+12" too). */
const numberIn = (e: JsonEntry) => num(e.value) ?? num(e.roll) ?? (e.roll ? fixedOf(e.roll) : undefined);
/**
 * A `use` command in its pieces: "/r heal 2d8+%Sabedoria Cura" → heal, "2d8+%Sabedoria", "Cura". The dice are the first word
 * (`%{Two words}` and `%"Two words"` held in it) when it has a number or a name in it; a save has only its label.
 */
export function useParts(text: string): { word: "atk" | "heal" | "save"; dice: string; label: string } | null {
  const m = /^\/(?:r|roll)\s+(atk|attack|heal|save)(?:\s+([^]*))?$/i.exec(text.trim());
  if (!m) return null;
  const word = m[1]!.toLowerCase() === "heal" ? "heal" : m[1]!.toLowerCase() === "save" ? "save" : "atk", rest = (m[2] ?? "").trim();
  if (word === "save") return { word, dice: "", label: rest };
  const d = /^((?:%\{[^}]*\}|%"[^"]*"|\S)+)(?:\s+([^]*))?$/.exec(rest);
  return d && /[\d%]/.test(d[1]!) ? { word, dice: d[1]!, label: (d[2] ?? "").trim() } : { word, dice: "", label: rest };
}

/** Nothing written in it (an item that gives nothing now): it counts as 0. */
const blank = (e: JsonEntry) => (e.value === undefined || e.value === "") && !e.roll;
const empty = (e: JsonEntry) => blank(e) && !e.formulas && !e.parts;
/** A name's number on this sheet (for the chat's roll pop-up), or undefined. `listed`: only the numbers it lists itself. */
export function numberOnSheet(sheet: JsonSheet, ref: string, listed = false): number | undefined {
  const e = find(namesOf(sheet, listed), ref);
  if (e && isOff(e)) return 0;
  return e ? numberIn(e) ?? (blank(e) ? 0 : undefined) : undefined;
}

/**
 * Works out every total made of parts and every formula, each once, in whatever order they need each other; one that leads back
 * to itself, names an entry that isn't there, or isn't a formula, is marked `wrong` (a value shows "?", a roll is left out).
 * `live`: with what the sheet's powers change in its numbers (changes.ts) and the token's effects (`fx`), never on the base.
 */
function settle(sheet: JsonSheet, fx: SheetFx[] = [], felt?: Map<JsonEntry, Felt>, live = false) {
  const names = namesOf(sheet), state = new Map<JsonEntry, "busy" | "done">();
  const passives = sheet.sections.flatMap(s => s.entries.filter(e => e.passive));
  // what's on an entry changes its fields before anything is worked out from them; what it gives the sheet, it gives as a power
  // that counts while the entry does
  const mods = new Map<JsonEntry, JsonEntry>();
  if (live) for (const s of sheet.sections) for (const e of s.entries) {
    applyMods(e, s);
    for (const p of modPowers(e)) mods.set(p, e);
  }
  const ofKind = new Map<JsonEntry, JsonField[]>();
  for (const s of sheet.sections) if (s.kind) for (const e of s.entries) ofKind.set(e, s.fields ?? []);
  const ofRow = new Map<JsonEntry, JsonField[]>();
  for (const s of sheet.sections) if (s.fields?.some(f => f.formula)) for (const e of s.entries) ofRow.set(e, s.fields);
  // the effects on each entry, and those that reach it through the entries its formulas name
  const own = new Map<JsonEntry, SheetFx[]>(), reached = new Map<JsonEntry, Set<string>>(), working: JsonEntry[] = [];
  const every = fx.filter(f => f.every);
  for (const f of fx) if (!f.every) { const e = find(names, f.ref); if (e) own.set(e, [...(own.get(e) ?? []), f]); }
  const sum = (e: JsonEntry, part: SheetFx["part"]) => (own.get(e) ?? []).filter(f => f.part === part && !f.set).reduce((n, f) => n + f.n, 0);
  // the changes of the powers that count, by the entry they go to
  const changes = new Map<JsonEntry, { from: JsonEntry; c: PassiveChange }[]>();
  const failed = (power: JsonEntry, c: PassiveChange, err: unknown) => {
    const from = mods.get(power) ?? power;
    from.changeWrong = [...(from.changeWrong ?? []), { to: c.to, why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) }];
  };
  if (live) for (const from of [...passives, ...mods.values()]) delete from.changeWrong;
  if (live) for (const from of [...passives, ...mods.keys()]) {
    if (isOff(from)) continue;
    const at = { find: (ref: string) => find(names, ref), own: (name: string) => ownText(from, name),
      section: (title: string) => sheet.sections.find(s => nameKey(s.title) === nameKey(title) || nameKey(s.title, true) === nameKey(title, true))?.entries };
    for (const c of from.passive!.changes ?? []) {
      try {
        const missed: string[] = [], to = targetsOf(c.to, from, at, missed);
        if (!to.length) throw new FormulaError("name", missed[0] ?? c.to);
        for (const n of missed) failed(from, c, new FormulaError("name", n));     // the others of the list change all the same
        for (const e of to) changes.set(e, [...(changes.get(e) ?? []), { from, c }]);
      } catch (err) { failed(from, c, err); }
    }
  }
  /** What the sheet's powers change in `e`, each worked out: a name in it is the power's own field, else the sheet's; `e`'s own is
   *  its number before them. */
  const givenTo = (e: JsonEntry): SheetFx[] => (changes.get(e) ?? []).flatMap(({ from, c }) => {
    const before = (ref: string) => (find(names, ref) === e ? numberIn(e) ?? 0 : lookup(ref));
    const look = (ref: string) => {
      const mine = ownText(from, ref);
      if (!mine) return before(ref);
      return num(mine) ?? (from.action ? actionLookup(from.action, before)(ref) : before(mine));
    };
    try { return [workChange(c, from.label, e, look, from.passive!.group)]; } catch (err) { failed(from, c, err); return []; }
  });
  // a total column, by "Section.Column" (%{Equipamento.Peso}): its entries worked out first, those turned off left out
  const totals = new Map<string, { s: JsonSection; f: JsonField }>(), adding = new Set<string>();
  for (const s of sheet.sections) for (const f of s.fields ?? []) if (f.total) {
    for (const bare of [false, true]) { const k = nameKey(`${s.title}.${f.name}`, bare); if (!totals.has(k)) totals.set(k, { s, f }); }
  }
  const total = (s: JsonSection, f: JsonField): number => {
    const k = `${s.title}.${f.name}`;
    if (adding.has(k)) throw new FormulaError("loop", k);
    adding.add(k);
    try {
      let n = 0;
      for (const e of s.entries) {
        if (isOff(e) && f.total !== "all") continue;
        if (state.get(e) === "busy") throw new FormulaError("loop", k);
        work(e);
        n += f.type === "check" ? (e.cells?.[f.name] === true ? 1 : 0) : num(e.cells?.[f.name]) ?? 0;
      }
      return Math.round(n * 100) / 100;
    } finally { adding.delete(k); }
  };
  const lookup = (ref: string): number => {
    const t = totals.get(nameKey(ref)) ?? totals.get(nameKey(ref, true));
    if (t && !find(names, ref)) return total(t.s, t.f);
    const e = find(names, ref);
    if (!e) throw new FormulaError("name", ref);
    if (state.get(e) === "busy") throw new FormulaError("loop", ref);
    const at = working[working.length - 1];
    if (isOff(e)) {
      if (at && !at.offs?.includes(e.label)) at.offs = [...(at.offs ?? []), e.label];
      return 0;
    }
    work(e);
    if (!e.roll && sheet.missing?.includes(e)) throw new FormulaError("name", ref);
    const came = reached.get(e);
    if (at && came?.size) { const s = reached.get(at) ?? new Set<string>(); came.forEach(n => s.add(n)); reached.set(at, s); }
    const n = numberIn(e) ?? (blank(e) ? 0 : undefined);
    if (n === undefined) throw new FormulaError(e.wrong ? "name" : "number", ref);
    // a roll alone keeps its dice as written (the effects join it when it's rolled), but what it's worth in formulas changes
    return num(e.value) === undefined ? n + sum(e, "value") : n;
  };
  const work = (e: JsonEntry) => {
    if (state.has(e)) return;
    state.set(e, "busy");
    working.push(e);
    for (const f of CALCULATED) {
      const formula = e.formulas?.[f];
      if (!formula) continue;
      try {
        const s = calc(formula, lookup);
        if (f === "value") e.value = sumHasDice(s) ? sumText(s) : Math.round(s.k * 100) / 100;
        else if (f === "max") { if (sumHasDice(s)) throw new FormulaError("dice"); e.max = Math.round(s.k); }
        else if (f === "threat") { if (sumHasDice(s)) throw new FormulaError("dice"); e.threat = Math.min(100, Math.max(2, Math.round(s.k))); }
        else if (f === "critDamage") e.critDamage = critText(formula, s);
        else if (f === "pierce") { if (sumHasDice(s)) throw new FormulaError("dice"); e.pierce = pierceOf(s.k); }
        else {
          const text = sumText(s, true);
          if (!DICE.test(text)) throw new FormulaError("dice");
          e[f] = text;
        }
      } catch (err) {
        const why: FormulaWhy = err instanceof FormulaError ? err.why : "syntax";
        e.wrong ??= { field: f, why, ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
        if (f === "value") e.value = "?"; else delete e[f];
      }
    }
    const command = e.formulas?.use && useParts(e.formulas.use);
    if (command) {
      try {
        const dice = command.dice && sumText(calc(command.dice, lookup), true);
        e.use = [`/r ${command.word}`, dice, command.label].filter(Boolean).join(" ");
      } catch (err) {
        e.wrong ??= { field: "use", why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
        delete e.use;
      }
    }
    const look = e.action ? actionLookup(e.action, lookup) : lookup;
    // what an attack is rolled with (Luta), for the effects on every attack
    const rolledWith = new Map<ActionStep, Set<JsonEntry>>();
    const hitLook = (step: ActionStep) => {
      const used = new Set<JsonEntry>(), noting = (ref: string) => { const x = find(names, ref); if (x) used.add(x); return lookup(ref); };
      rolledWith.set(step, used);
      return actionLookup(e.action!, noting);
    };
    for (const step of e.action?.steps ?? []) {
      delete step.notes;
      delete step.tests;
      const notes = e.action ? [step.dice, step.hit, step.extra, step.formula, step.hitFormula, step.extraFormula, step.critFormula, step.pierceFormula].flatMap(f => f ? formulaNotes(f, e.action!) : []) : [];
      if (notes.length) step.notes = [...new Set(notes)];
      if (!step.formula && !step.hitFormula && !step.extraFormula && !step.critFormula && !step.pierceFormula) continue;
      delete step.wrong;
      for (const [from, to] of [["formula", "dice"], ["hitFormula", "hit"], ["extraFormula", "extra"], ["critFormula", "critDamage"], ["pierceFormula", "pierce"]] as const) {
        const f = step[from];
        if (!f) continue;
        try {
          const came = calc(withDiceFields(f.replace(/^\s*=/, ""), e.action!), to === "hit" ? hitLook(step) : look);
          if (to === "critDamage") { step.critDamage = critText(f, came, e.action!.fields); continue; }
          if (to === "pierce") { if (sumHasDice(came)) throw new FormulaError("dice"); step.pierce = pierceOf(came.k); continue; }
          const worked = sumText(came, true), text = to === "hit" && /^\d+$/.test(worked) ? `+${worked}` : worked;
          if (!DICE.test(text)) throw new FormulaError("dice");
          step[to] = to === "extra" ? text.replace(/^\+/, "") : text;
        } catch (err) {
          step.wrong ??= { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
          delete step[to];
        }
      }
    }
    for (const step of e.action?.steps ?? []) {
      delete step.fx;
      const rolled = rolledWith.get(step);
      if (rolled?.size) step.tests = [...rolled].map(x => x.label);
      if (!every.length || step.do !== "atk" || !step.hit || step.vs) continue;
      const adding = (on: "hit" | "damage") => {
        const mine = every.filter(f => f.every === on), dice = mine.flatMap(f => f.text ?? []);
        const had = on === "hit" ? givenTwice(mine, [...(rolledWith.get(step) ?? [])].flatMap(x => (isOff(x) ? [] : (own.get(x) ?? []).filter(f => f.part === "value" && !f.set)))) : 0;
        const bonus = mine.reduce((n, f) => n + f.n, 0) - had;
        return bonus || dice.length ? { bonus, dice } : undefined;
      };
      const hit = adding("hit"), dice = adding("damage");
      if (hit || dice) step.fx = { ...(hit ? { hit } : {}), ...(dice ? { dice } : {}) };
    }
    if (e.action) {
      workFields(e.action, look);
      if (e.action.cost || e.action.upkeep || e.action.spend) workCosts(e.action, look);
      if (e.action.options) workOptions(e.action, look);
      // the passives that count now (a box unticked turns one off)
      workPassives(e.action, e.label, passives.filter(p => !isOff(p)).map((p): { label: string; passive: Passive; own?: boolean } => ({ label: p.label, passive: p.passive! }))
        .concat(live ? (e.mods ?? []).flatMap(m => (m.passive ? [{ label: m.label, passive: m.passive, own: true }] : [])) : []), look);
      if (e.action.cost?.every(c => c.value !== undefined)) e.cost = e.action.cost.map(c => ({ resource: costResource(c), value: c.value! }));
    }
    for (const p of e.parts ?? []) {
      if (!p.formula) continue;
      delete p.wrong;
      try {
        const s = calc(p.formula, lookup);
        if (sumHasDice(s)) throw new FormulaError("dice");
        p.value = Math.round(s.k);
      } catch (err) {
        p.wrong = { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) };
        e.wrong ??= { field: "roll", ...p.wrong };
        p.value = 0;
      }
    }
    for (const [name, formula] of Object.entries(e.cellFormulas ?? {})) {
      if (e.cellWrong) delete e.cellWrong[name];
      try {
        const s = calc(formula, lookup);
        if (sumHasDice(s)) throw new FormulaError("dice");
        e.cells = { ...e.cells, [name]: Math.round(s.k * 100) / 100 };
      } catch (err) {
        e.cellWrong = { ...e.cellWrong, [name]: { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) } };
        if (e.cells) delete e.cells[name];
      }
    }
    if (e.cellWrong && !Object.keys(e.cellWrong).length) delete e.cellWrong;
    const kindFields = ofKind.get(e);
    if (kindFields) mirrorCells(e, kindFields);                          // before a total of its section adds it up
    const rowFields = ofRow.get(e);
    if (rowFields) workRow(e, rowFields, lookup);
    if (e.parts) e.roll = signed(e.parts.reduce((n, p) => {
      if (p.check && !p.on) return n;
      if (!p.of) return n + (p.value ?? 0);
      try { return n + lookup(p.of); } catch { return n; }
    }, 0));
    const effects = own.get(e) ?? [], given = countedChanges(e, givenTo(e), effects), mine = given.length || effects.length ? [...given, ...effects] : undefined;
    if (mine) {
      // what sets a number first (the last one wins), then what adds; a number an effect adds to a roll alone joins it when it's rolled
      const most = e.max;
      for (const f of mine) if (f.set) makeChange(e, f);
      for (const f of given) if (!f.set) makeChange(e, f);
      for (const f of effects) if (!f.set && (f.part !== "value" || num(e.value) !== undefined)) makeChange(e, f);
      if (e.max !== undefined && e.max !== most && typeof e.value === "number") e.value = Math.min(e.value, e.max);
      const s = reached.get(e) ?? new Set<string>();
      mine.forEach(f => s.add(f.name));
      reached.set(e, s);
    }
    working.pop();
    state.set(e, "done");
    if (felt && (mine || reached.get(e)?.size)) felt.set(e, { own: mine ?? [], through: [...(reached.get(e) ?? [])].filter(n => !mine?.some(f => f.name === n)) });
  };
  for (const s of sheet.sections) for (const e of s.entries) work(e);
  if (sheet.missing) { sheet.missing.forEach(work); sheet.missing = sheet.missing.filter(e => e.roll); }      // one that can't be worked out isn't there
  for (const s of sheet.sections) {
    const sums: Record<string, number> = {};
    for (const f of s.fields ?? []) if (f.total) { try { sums[f.name] = total(s, f); } catch { sums[f.name] = 0; } }
    if (Object.keys(sums).length) s.totals = sums; else delete s.totals;
  }
}

/** A row's formula columns worked out, in turn (one may name another): its own cells first, the sheet's entries behind them. */
function workRow(e: JsonEntry, fields: JsonField[], sheet: (ref: string) => number) {
  const busy = new Set<string>(), done = new Set<string>();
  const cell = (f: JsonField): number => {
    if (f.formula && !done.has(f.name)) {
      if (busy.has(f.name)) throw new FormulaError("loop", f.name);
      busy.add(f.name);
      try {
        const s = calc(f.formula.replace(/^\s*=/, ""), look);
        if (sumHasDice(s)) throw new FormulaError("dice");
        e.cells = { ...e.cells, [f.name]: Math.round(s.k * 100) / 100 };
      } finally { busy.delete(f.name); done.add(f.name); }
    }
    const v = e.cells?.[f.name];
    return typeof v === "boolean" ? (v ? 1 : 0) : num(v) ?? f.blank ?? 0;
  };
  const look = (ref: string): number => {
    const f = fields.find(x => nameKey(x.name) === nameKey(ref) || nameKey(x.name, true) === nameKey(ref, true));
    return f && f.type !== "text" && f.type !== "choice" ? cell(f) : sheet(ref);
  };
  for (const f of fields) {
    if (!f.formula) continue;
    if (e.cellWrong) delete e.cellWrong[f.name];
    try { cell(f); } catch (err) {
      done.add(f.name);
      if (e.cells) delete e.cells[f.name];
      e.cellWrong = { ...e.cellWrong, [f.name]: { why: err instanceof FormulaError ? err.why : "syntax", ...(err instanceof FormulaError && err.ref ? { ref: err.ref } : {}) } };
    }
  }
  if (e.cellWrong && !Object.keys(e.cellWrong).length) delete e.cellWrong;
  if (e.cells && !Object.keys(e.cells).length) delete e.cells;
}

// ---------------------------------------------------------------- effects on the sheet
/** What an effect on the token does to an entry, by its name (`ref`, as a formula names it): its number, or its max. */
export type SheetFx = {
  ref: string; part: ChangePart; name: string; n: number;
  /** it sets the number instead of adding to it; `text`: dice, or words, in place of `n` */
  set?: true; text?: string;
  group?: string;
  /** one of the sheet's own powers does it (changes.ts); `free`: it didn't say which part of the entry */
  passive?: true; free?: true;
  /** it's on every attack's roll to hit, or every attack's damage (`ref` is empty): it joins the attacks of actions */
  every?: "hit" | "damage";
};
/** The effects an entry shows: its own, with their numbers, and those reaching it through the entries it's worked out from. */
export type Felt = { own: SheetFx[]; through: string[] };

/** Whether a power of the sheet changes its numbers now. */
const changesNow = (sheet: JsonSheet) => sheet.sections.some(s => s.entries.some(e => (e.passive?.changes && !isOff(e)) || e.mods?.some(m => m.passive)));
/** A live sheet's base: what an action is worked out again from, so that nothing counts twice. */
const baseOf = new WeakMap<JsonSheet, JsonSheet>();
/**
 * The sheet as its powers and the token's effects leave it, worked out again: the base stays as it is. `felt`: each changed entry of the copy,
 * with its base (the same entry of `sheet`) and what changed it.
 */
export function liveSheet<S extends JsonSheet>(sheet: S, fx: SheetFx[]): { sheet: S; fx: SheetFx[]; felt: Map<S["sections"][number]["entries"][number], Felt & { base: JsonEntry }> } {
  if (!fx.length && !changesNow(sheet) && !sheet.missing?.length) return { sheet, fx, felt: new Map() };
  const copy = structuredClone(sheet) as S, felt = new Map<JsonEntry, Felt>();
  // formulas are worked out again from what they say (and may go wrong again); the rest stays as it's written
  for (const s of copy.sections) for (const e of s.entries) { delete e.wrong; delete e.offs; delete e.cellWrong; }
  settle(copy, fx, felt, true);
  baseOf.set(copy, sheet);
  const out = new Map<JsonEntry, Felt & { base: JsonEntry }>();
  copy.sections.forEach((s, i) => s.entries.forEach((e, j) => { const f = felt.get(e); if (f) out.set(e, { ...f, base: sheet.sections[i]!.entries[j]! }); }));
  return { sheet: copy, fx, felt: out as never };
}

/** The action of `entry` (one of `sheet`'s, as `liveSheet` left it) as `action` has it now (options changed its fields), worked
 *  out again on a copy of the sheet: its steps' dice, its fields, costs, DC. Undefined when the entry isn't on it. */
export function reworkAction(sheet: JsonSheet, fx: SheetFx[], entry: JsonEntry, action: Action): Action | undefined {
  const i = sheet.sections.findIndex(s => s.entries.includes(entry));
  if (i < 0) return undefined;
  const j = sheet.sections[i]!.entries.indexOf(entry), copy = structuredClone(baseOf.get(sheet) ?? sheet);
  for (const s of copy.sections) for (const e of s.entries) { delete e.wrong; delete e.offs; delete e.cellWrong; }
  const e = copy.sections[i]!.entries[j]!;
  e.action = structuredClone(action);
  settle(copy, fx, undefined, true);
  return e.action;
}

/** Rollables point at a field; a JSON sheet has none on a page. */
const field = (label: string): SheetField => ({ name: label, page: 0, rect: [0, 0, 0, 0], text: "", uses: [] });

const INITIATIVE = /^(init|initiative?|iniciativa)\b/i;
/** What can be clicked. `main`: the table's main dice ("1d20"), put in front of a bare modifier. */
export function jsonRollables(sheet: JsonSheet, main = "1d20"): Rollable[] {
  const full = (r: string) => (/^[+-]/.test(r) ? `${main}${r}` : r);
  // a part that adds an entry by another name ({ label: "DES", of: "Destreza" }) gives that entry its short name
  const akas = new Map<string, Set<string>>();
  for (const s of sheet.sections)
    for (const e of s.entries)
      for (const p of e.parts ?? [])
        if (p.of && p.label && p.label.toLowerCase() !== p.of.toLowerCase()) {
          const k = p.of.toLowerCase();
          if (!akas.has(k)) akas.set(k, new Set());
          akas.get(k)!.add(p.label);
        }
  const akaOf = (label: string) => { const a = akas.get(label.toLowerCase()); return a ? { aka: [...a] } : {}; };
  const out: Rollable[] = [];
  for (const s of sheet.sections)
    for (const e of s.entries) {
      const initiative = e.kind === "initiative" || (!e.kind && INITIATIVE.test(e.label));
      if (e.kind === "attack") {
        const setup = cleanSetup(e), damage = setup.hurts === false ? undefined : e.damage;
        out.push({ field: field(e.label), label: e.label, kind: "attack", roll: e.roll && setup.test !== false ? full(e.roll) : "", ...(damage ? { damage } : {}),
          threat: e.threat ?? 20, times: e.times ?? 2, ...(e.cost?.length ? { cost: e.cost } : {}), ...(Object.keys(setup).length ? { setup } : {}) });
        if (damage) out.push({ field: field(e.label), label: e.label, kind: "damage", roll: damage, of: e.label });
      } else if (e.roll && !e.say) out.push({ field: field(e.label), label: e.label, ...akaOf(e.label), kind: initiative ? "initiative" : "roll", roll: full(e.roll) });
    }
  for (const e of sheet.missing ?? []) if (e.roll) out.push({ field: field(e.label), label: e.label, kind: INITIATIVE.test(e.label) ? "initiative" : "roll", roll: full(e.roll), missing: true });
  return out;
}

/** The token's resources this sheet has (matched by name, any case): a number with `max` fills a bar, a number alone a value. */
export function jsonValues(sheet: JsonSheet, resources: Resource[]): Record<string, ResourceValue> {
  const out: Record<string, ResourceValue> = {};
  const byName = new Map(resources.map(r => [r.name.trim().toLowerCase(), r]));
  for (const s of sheet.sections)
    for (const e of s.entries) {
      const r = byName.get(e.label.toLowerCase());
      if (!r || out[r.id]) continue;
      const v = num(e.value) ?? null, m = e.max ?? null;
      if (v === null && m === null) continue;
      out[r.id] = r.kind === "bar" ? { v, m: m ?? v } : { v, m: null };
    }
  return out;
}

/** The entry that holds a token resource: the first whose label is its name (any case). */
export function resourceEntry<E extends JsonEntry>(sheet: { sections: { entries: E[] }[] }, r: Resource): E | undefined {
  const name = r.name.trim().toLowerCase();
  for (const s of sheet.sections) for (const e of s.entries) if (e.label.toLowerCase() === name) return e;
  return undefined;
}
/** A resource as its entry has it, nothing made up: no `max` written is no maximum. */
export function resourceOnSheet(sheet: JsonSheet, r: Resource): ResourceValue | undefined {
  const e = resourceEntry(sheet, r);
  const v = e ? num(e.value) ?? null : null, m = e?.max ?? null;
  return v === null && m === null ? undefined : { v, m: r.kind === "bar" ? m : null };
}
/** What the sheet's own powers add to a resource's number and to its maximum now ("+10 max HP"): `live` is the sheet as they leave it. */
export function resourceGiven(sheet: JsonSheet, live: JsonSheet, r: Resource): { v: number; m: number } {
  const was = resourceOnSheet(sheet, r), now = sheet === live ? was : resourceOnSheet(live, r);
  return { v: (now?.v ?? 0) - (was?.v ?? 0), m: (now?.m ?? 0) - (was?.m ?? 0) };
}
/** A number as a sheet writes it: 5, "5", "-2.5". */
export const plainNumber = num;
