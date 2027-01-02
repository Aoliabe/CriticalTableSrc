// draft.ts — a character sheet as the sheet workshop edits it: sections of entries, each entry one of a few kinds (a number, a
// resource, an attack…) that say which of its fields are asked for. Every field is text as it's typed, formulas too ("=…", "%Name");
// `toRaw` turns it into the JSON sheet (docs/character-sheet-json.md), `fromSheet` reads one back. Nothing here knows the table.
import { TURN_COSTS, type ActionKind, type CreationStep, type TurnCost } from "@criticaltable/shared";
import { LABELED, SHEET_FORMAT, type FieldType, type Labeled, type JsonEntry, type JsonField, type JsonSheet } from "../shared/sheet/json";
import { cleanAction } from "../shared/sheet/action";
import { changesText, cleanChanges } from "../shared/sheet/changes";
import { nameKey } from "../shared/sheet/formula";
import type { SectionLook, SheetLook } from "../shared/sheet/look";
import type { SheetWarning } from "../shared/sheet/warnings";

export type EntryType = "text" | "number" | "resource" | "roll" | "initiative" | "attack" | "skill" | "power";
export const ENTRY_TYPES: EntryType[] = ["text", "number", "resource", "roll", "initiative", "attack", "skill", "power"];
/** The fields an entry is asked for, by its kind (a field that holds something is asked for whatever the kind). */
export type Field = "value" | "max" | "roll" | "damage" | "threat" | "times" | "use" | "parts" | "cost" | "dtype" | "critType" | "critDamage" | "tags" | "pierce" | "effects" | "turn" | "changes";
export const FIELDS_OF: Record<EntryType, Field[]> = {
  text: ["value"], number: ["value", "roll"], resource: ["value", "max"], roll: ["roll"], initiative: ["roll"],
  attack: ["roll", "damage", "threat", "times", "dtype", "critType", "critDamage", "tags", "pierce", "turn", "cost", "effects"], skill: ["parts"], power: ["use", "cost", "changes"],
};
/** What an attack may cost the turn ("" : not said, the table asks). */
export const TURNS: ("" | TurnCost)[] = ["", ...TURN_COSTS];

export type DraftPart = { key: string; label: string; of: string; value: string; check: boolean; on: boolean };
export type DraftCost = { key: string; resource: string; value: string;
  /** paid again for each target, as the file says (the workshop has no field for it) */
  each?: boolean };
/** What a file's entry says that the workshop doesn't ask for: written back as it was, so opening a sheet here loses nothing. */
export type KeptEntry = Pick<JsonEntry, "action" | "from" | "passive" | "pin" | "defense" | "remove" | "mods">;
/** An effect an attack puts on: its name in the table's System → Effects, and turns (a number or dice; empty: the effect's own); `crit`: only on a critical. */
export type DraftEffect = { key: string; name: string; turns: string; crit?: boolean };
export type DraftEntry = {
  key: string; type: EntryType; label: string;
  value: string; max: string; roll: string; damage: string; threat: string; times: string; use: string; text: string; source: string;
  check: boolean; on: boolean; parts: DraftPart[]; cost: DraftCost[];
  /** what it changes in the sheet's numbers, a line each ("Strength +2"); with which bonuses it doesn't add up; one of these at a time */
  changes: string; group: string; one: string;
  /** clicked at the table: said in the chat instead of rolled */
  say: boolean;
  /** an attack's: rolls to hit, rolls damage, its damage type or element, the effects it puts on, what it costs the turn */
  tests: boolean; hurts: boolean; dtype: string; /** its damage's type on a critical, instead of its own */ critType: string; /** its critical's own damage */ critDamage: string; /** its tags, with commas */ tags: string; /** how much flat reduction it ignores */ pierce: string; effects: DraftEffect[]; turn: "" | TurnCost;
  /** its section's columns, by the column's key: typed text (a number or formula too), or a box */
  cells: Record<string, string | boolean>;
  kept?: KeptEntry;
};
/** A section's column, as every entry of it fills it; a choice's options as typed, split by commas. */
export type DraftField = { key: string; name: string; type: FieldType; options: string; total: boolean | "all";
  /** a choice's options from a list of the system's actions (System → Actions); `options` are the fallback */
  list?: string;
  /** a number column worked out on each row ("=%Quantidade*%Espaços"); `blank`: what an empty cell of a number column counts as in them */
  formula?: string; blank?: string };
/** `labels`: how the section names its usual fields (the field stays, only its words change); `hidden`: usual fields it doesn't ask for. */
export type DraftSection = {
  key: string; title: string; columns: number; fields: DraftField[]; labels: Partial<Record<Labeled, string>>; hidden: Field[]; entries: DraftEntry[];
  /** players may add and remove its entries at the table */
  addable?: boolean;
  /** its entries are actions of this kind of the system (Magia): the kind's fields are its columns */
  kind?: string;
  /** the sheet's tab it's on; none: every tab */
  tab?: string;
  /** how it looks, where it differs from the sheet's (the Layout tab) */
  look?: SectionLook;
};
export const isLabeled = (f: Field): f is Labeled => (LABELED as readonly string[]).includes(f);
/** `rules`: the library file of a system whose action kinds and lists the workshop offers (only the workshop keeps it). */
export type Draft = { name: string; system: string; notes: string; look?: SheetLook; sections: DraftSection[]; rules?: { assetId: number; title: string }; /** the sheet's own steps of creating a character */ creation?: CreationStep[];
  /** what its file says that wasn't read, so isn't in what's saved */ unread?: SheetWarning[] };

let next = 0;
export const newKey = () => `k${++next}`;

const EMPTY: Omit<DraftEntry, "key" | "type" | "label"> = {
  value: "", max: "", roll: "", damage: "", threat: "", times: "", use: "", text: "", source: "", check: false, on: false, parts: [], cost: [], say: false,
  tests: true, hurts: true, dtype: "", critType: "", critDamage: "", tags: "", pierce: "", effects: [], turn: "", cells: {}, changes: "", group: "", one: "",
};
export const newPart = (p: Partial<DraftPart> = {}): DraftPart => ({ key: newKey(), label: "", of: "", value: "", check: false, on: false, ...p });
export const newCost = (): DraftCost => ({ key: newKey(), resource: "", value: "" });
export const newEffect = (e: Partial<DraftEffect> = {}): DraftEffect => ({ key: newKey(), name: "", turns: "", ...e });
export const newEntry = (type: EntryType, e: Partial<DraftEntry> = {}): DraftEntry => ({ key: newKey(), type, label: "", ...EMPTY, ...e });
export const newSection = (title = "", entries: DraftEntry[] = [], columns = 2, fields: DraftField[] = [], labels: DraftSection["labels"] = {}, hidden: Field[] = []): DraftSection =>
  ({ key: newKey(), title, columns, fields, labels, hidden, entries });
export const newField = (f: Partial<DraftField> = {}): DraftField => ({ key: newKey(), name: "", type: "text", options: "", total: false, ...f });
/** The section as one of a kind: the kind's fields it hasn't yet become its columns (a formula is typed in a number column). */
export function ofKind(s: DraftSection, kind: ActionKind | undefined): DraftSection {
  if (!kind) return { ...s, kind: undefined };
  const has = new Set(s.fields.map(f => f.name.trim().toLowerCase()));
  const more = kind.fields.filter(f => !has.has(f.name.toLowerCase())).map(f => newField({
    name: f.name, type: f.type === "choice" ? "choice" : f.type === "text" || f.type === "row" ? "text" : "number", ...(f.list ? { list: f.list } : {}),
  }));
  return { ...s, kind: kind.name, fields: [...s.fields, ...more] };
}
/** A choice's options as the sheet keeps them. */
export const optionsOf = (f: DraftField) => [...new Set(f.options.split(",").map(o => o.trim()).filter(Boolean))];
export const emptyDraft = (): Draft => ({ name: "", system: "", notes: "", sections: [newSection()] });
/** A draft kept by an older workshop, its entries given the fields added since. */
export const filled = (d: Draft): Draft => ({ ...d, sections: d.sections.map(s => ({ ...s, fields: s.fields ?? [], labels: s.labels ?? {}, hidden: s.hidden ?? [], entries: s.entries.map(e => ({ ...EMPTY, ...e })) })) });

/** Whether a field is asked for on this entry: by its kind, or because it holds something. */
export function shows(e: DraftEntry, f: Field): boolean {
  if (FIELDS_OF[e.type].includes(f)) return true;
  return f === "parts" ? e.parts.length > 0 : f === "cost" ? e.cost.length > 0 : f === "effects" ? e.effects.length > 0 : e[f] !== "";
}

/** The usual fields a section's entries ask for (by their kinds, or because they hold them), in the order the kinds list them. */
export function usedFields(s: DraftSection): Field[] {
  const order: Field[] = ["value", "max", "roll", "damage", "threat", "times", "dtype", "critType", "critDamage", "tags", "pierce", "turn", "use", "parts", "cost", "effects", "changes"];
  return order.filter(f => s.entries.some(e => shows(e, f)));
}
/** What an entry keeps when its section doesn't ask for some usual fields. */
function without(e: DraftEntry, hidden: Field[]): DraftEntry {
  const out = { ...e };
  for (const f of hidden) {
    if (f === "parts" || f === "cost" || f === "effects") out[f] = [];
    else if (f === "turn") out.turn = "";
    else out[f] = "";
  }
  return out;
}

/** The entry as another kind: what the new kind doesn't ask for goes; an attack starts with its usual numbers. */
export function retype(e: DraftEntry, type: EntryType): DraftEntry {
  const keep = new Set(FIELDS_OF[type]), out: DraftEntry = { ...e, type };
  for (const f of ["value", "max", "roll", "damage", "threat", "times", "use", "dtype", "critType", "critDamage", "tags", "pierce", "turn", "changes"] as const) if (!keep.has(f)) out[f] = "";
  if (!keep.has("parts")) out.parts = [];
  if (!keep.has("cost")) out.cost = [];
  if (!keep.has("effects")) out.effects = [];
  if (type !== "attack") { out.tests = true; out.hurts = true; }
  return { ...out, ...startOf(type, out) };
}

/** What a new entry of a kind starts with (only where it's still empty). */
function startOf(type: EntryType, e: DraftEntry): Partial<DraftEntry> {
  const s: Partial<DraftEntry> = {};
  if ((type === "roll" || type === "initiative" || type === "attack") && !e.roll) s.roll = "+0";
  if (type === "attack") { if (!e.damage) s.damage = "1d6"; if (!e.threat) s.threat = "20"; if (!e.times) s.times = "2"; }
  if (type === "resource" && !e.max) s.max = e.value || "10";
  if (type === "resource" && !e.value) s.value = s.max ?? e.max;
  return s;
}
export const startEntry = (type: EntryType, label = "") => { const e = newEntry(type, { label }); return { ...e, ...startOf(type, e) }; };

// ---------------------------------------------------------------- to and from the JSON sheet
const NUMBER = /^[+-]?\d+(\.\d+)?$/;
/** A typed value: a number when it's one ("16", "-2"), else the words or the formula. */
const valueOf = (v: string): string | number => (NUMBER.test(v.trim()) ? Number(v.trim()) : v.trim());

/** The sheet as a JSON object (with `format`), only what's filled in; formulas stay in their fields. */
export function toRaw(d: Draft): Record<string, unknown> {
  return {
    format: SHEET_FORMAT, name: d.name.trim(),
    ...(d.system.trim() ? { system: d.system.trim() } : {}),
    ...(d.notes.trim() ? { notes: d.notes.trim() } : {}),
    ...(d.look ? { look: d.look } : {}),
    ...(d.creation?.length ? { creation: d.creation } : {}),
    sections: d.sections.map(s => ({
      title: s.title.trim(), ...(s.columns !== 2 ? { columns: s.columns } : {}),
      ...labelsOf(s), ...(s.addable ? { addable: true } : {}), ...(s.kind?.trim() ? { kind: s.kind.trim() } : {}), ...(s.tab?.trim() ? { tab: s.tab.trim() } : {}), ...(s.look ? { look: s.look } : {}),
      ...(s.fields.some(f => f.name.trim()) ? { fields: s.fields.filter(f => f.name.trim()).map(fieldOf) } : {}),
      entries: s.entries.filter(e => e.label.trim()).map(e => ({ ...entryOf(without(e, s.hidden ?? [])), ...cellsOf(e, s.fields) })),
    })).filter(s => s.title || s.entries.length),
  };
}

function labelsOf(s: DraftSection): { labels?: Partial<Record<Labeled, string>> } {
  const labels: Partial<Record<Labeled, string>> = {};
  for (const k of LABELED) { const l = s.labels?.[k]?.trim(); if (l && !s.hidden?.includes(k)) labels[k] = l; }
  return Object.keys(labels).length ? { labels } : {};
}

function fieldOf(f: DraftField): JsonField {
  return { name: f.name.trim(), type: f.type, ...(f.type === "choice" ? { options: optionsOf(f), ...(f.list?.trim() ? { list: f.list.trim() } : {}) } : {}),
    ...((f.type === "number" || f.type === "check") && f.total ? { total: f.total } : {}),
    ...(f.type === "number" && f.formula?.trim() ? { formula: f.formula.trim() } : {}),
    ...(f.type === "number" && !f.formula?.trim() && Number(f.blank) ? { blank: Number(f.blank) } : {}) };
}

/** An entry's cells, by its section's column names: only what's filled in. */
function cellsOf(e: DraftEntry, fields: DraftField[]): { cells?: Record<string, string | number | boolean> } {
  const cells: Record<string, string | number | boolean> = {};
  for (const f of fields) {
    const v = e.cells[f.key];
    if (!f.name.trim() || v === undefined) continue;
    if (f.type === "check") { if (v === true) cells[f.name.trim()] = true; }
    else if (typeof v === "string" && v.trim()) cells[f.name.trim()] = f.type === "number" ? valueOf(v) : v.trim();
  }
  return Object.keys(cells).length ? { cells } : {};
}

function entryOf(e: DraftEntry): Record<string, unknown> {
  const out: Record<string, unknown> = { label: e.label.trim() };
  // an attack that doesn't roll to hit (or for damage) keeps those fields here, to come back when ticked again, but writes none
  const attack = e.type === "attack", tests = !attack || e.tests, hurts = !attack || e.hurts;
  if (e.value.trim()) out.value = valueOf(e.value);
  if (e.max.trim()) out.max = valueOf(e.max);
  if (e.roll.trim() && !e.parts.length && tests) out.roll = e.roll.trim();
  if (attack || e.type === "initiative") out.kind = e.type;
  if (e.damage.trim() && hurts) out.damage = e.damage.trim();
  if (e.threat.trim() && tests) out.threat = valueOf(e.threat);
  if (e.times.trim() && tests) out.times = valueOf(e.times);
  if (attack) {
    if (!tests) out.test = false;
    if (!hurts) out.hurts = false;
    if (e.dtype.trim() && hurts) out.type = e.dtype.trim();
    if (e.critType.trim() && hurts && tests) out.critType = e.critType.trim();
    if (e.critDamage.trim() && hurts && tests) out.critDamage = e.critDamage.trim();
    const tags = e.tags.split(",").map(x => x.trim()).filter(Boolean), pierce = e.pierce.trim();
    if (tags.length && hurts) out.tags = tags;
    if (pierce && hurts) out.pierce = /^\d+$/.test(pierce) ? Number(pierce) : pierce;
    const effects = e.effects.filter(x => x.name.trim()).map(x => ({ name: x.name.trim(), ...(x.turns.trim() ? { turns: x.turns.trim() } : {}), ...(x.crit ? { crit: true } : {}) }));
    if (effects.length) out.effects = effects;
    if (e.turn) out.turn = e.turn;
  }
  if (e.use.trim()) out.use = e.use.trim();
  if (e.text.trim()) out.text = e.text.trim();
  if (e.source.trim()) out.source = e.source.trim();
  const parts = e.parts.filter(p => p.label.trim() || p.of.trim()).map(p => ({
    label: p.label.trim(),
    ...(p.of.trim() ? { of: p.of.trim() } : { value: p.value.trim() ? valueOf(p.value) : 0 }),
    ...(p.check ? { check: true, on: p.on } : {}),
  }));
  if (parts.length) out.parts = parts;
  const cost = e.cost.filter(c => c.resource.trim() && Number(c.value) > 0).map(c => ({ resource: c.resource.trim(), value: Math.round(Number(c.value)), ...(c.each ? { each: true } : {}) }));
  if (cost.length) out.cost = cost;
  if (e.check) { out.check = true; out.on = e.on; }
  if (e.say && !attack) out.say = true;
  const { defense, remove, passive, ...kept } = e.kept ?? {}, changes = cleanChanges(e.changes);
  const gives = { ...passive, ...(changes.length ? { changes, ...(e.group.trim() ? { group: e.group.trim() } : {}) } : {}), ...(e.one.trim() ? { one: e.one.trim() } : {}) };
  return { ...out, ...kept, ...(Object.keys(gives).length ? { passive: gives } : {}), ...(attack && defense ? { defense } : {}), ...(attack && remove ? { remove } : {}) };
}

const text = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/** A sheet read from a file (parseSheetJson): its formulas as they were written, not what they came to. */
export function fromSheet(sheet: JsonSheet): Draft {
  return {
    name: sheet.name, system: sheet.system ?? "", notes: sheet.notes ?? "", ...(sheet.look ? { look: sheet.look } : {}), ...(sheet.creation ? { creation: sheet.creation } : {}),
    sections: sheet.sections.map(s => {
      const fields = (s.fields ?? []).map(f => newField({ name: f.name, type: f.type, options: (f.options ?? []).join(", "), total: f.total ?? false, ...(f.list ? { list: f.list } : {}),
        ...(f.formula ? { formula: f.formula } : {}), ...(f.blank ? { blank: String(f.blank) } : {}) }));
      const entries = s.entries.map(e => ({
        ...draftOf(e, s.kind ? fields.filter(f => f.type !== "check").map(f => f.name) : []),
        cells: Object.fromEntries(fields.flatMap(f => {
          const v = e.cellFormulas?.[f.name] ?? e.cells?.[f.name];
          return v === undefined ? [] : [[f.key, f.type === "check" ? v === true : String(v)]];
        })),
      }));
      // a table's section that holds none of a usual field its kinds would ask for had it removed
      const held = (f: Field) => entries.some(e => (Array.isArray(e[f as keyof DraftEntry]) ? (e[f as keyof DraftEntry] as unknown[]).length > 0 : e[f as keyof DraftEntry] !== ""));
      const hidden = fields.length && !entries.some(e => e.type === "attack")
        ? (["value", "max", "roll", "use"] as Field[]).filter(f => !held(f) && entries.some(e => FIELDS_OF[e.type].includes(f))) : [];
      return { ...newSection(s.title, entries, s.columns ?? 2, fields, { ...s.labels }, hidden), ...(s.addable ? { addable: true } : {}), ...(s.kind ? { kind: s.kind } : {}), ...(s.tab ? { tab: s.tab } : {}), ...(s.look ? { look: s.look } : {}) };
    }),
  };
}

/** What to keep of an entry as it was written, not as it was worked out. `columns`: a kind's section's, which hold the action's
 *  fields of those names (kept twice, one emptied in the workshop would come back). */
function keptOf(e: JsonEntry, columns: string[]): KeptEntry | undefined {
  const out: KeptEntry = {}, own = new Set(columns.map(c => nameKey(c)));
  const fields = Object.fromEntries(Object.entries(e.action?.fields ?? {}).filter(([k]) => !own.has(nameKey(k))));
  const action = e.action && cleanAction({ ...e.action, fields });
  if (action && (action.steps.length || Object.keys(action).some(k => k !== "kind" && k !== "steps"))) out.action = action;
  if (e.from) out.from = e.from;
  if (e.passive) {                                                          // its changes are the workshop's fields
    const { changes: _, group: __, one: ___, ...rest } = e.passive;
    if (Object.keys(rest).length) out.passive = rest;
  }
  if (e.pin) out.pin = true;
  if (e.mods) out.mods = e.mods;
  if (e.defense) out.defense = e.defense;
  if (e.remove?.length) out.remove = e.remove;
  return Object.keys(out).length ? out : undefined;
}

function draftOf(e: JsonEntry, columns: string[] = []): DraftEntry {
  const f = e.formulas ?? {}, kept = keptOf(e, columns);
  return newEntry(typeOf(e), {
    label: e.label, value: text(f.value ?? e.value), max: text(f.max ?? e.max), roll: e.parts?.length ? "" : text(f.roll ?? e.roll),
    damage: text(f.damage ?? e.damage), threat: text(f.threat ?? e.threat), times: text(e.times), use: text(f.use ?? e.use), text: e.text ?? "", source: e.source ?? "",
    check: !!e.check, on: !!e.on, say: !!e.say,
    parts: (e.parts ?? []).map(p => newPart({ label: p.label, of: p.of ?? "", value: p.of ? "" : text(p.formula ?? p.value), check: !!p.check, on: !!p.on })),
    // an action's own costs came out here worked out: they stay in it, as formulas
    cost: (e.action?.cost ? [] : e.cost ?? []).map(c => ({ ...newCost(), resource: c.resource, value: String(c.value), ...(c.each ? { each: true } : {}) })),
    tests: e.test !== false, hurts: e.hurts !== false, dtype: e.type ?? "", critType: e.critType ?? "", critDamage: text(f.critDamage ?? e.critDamage), tags: (e.tags ?? []).join(", "), pierce: text(f.pierce ?? e.pierce), turn: e.turn ?? "",
    effects: (e.effects ?? []).map(x => newEffect({ name: x.name, turns: x.turns ?? "", ...(x.crit ? { crit: true } : {}) })),
    changes: changesText(e.passive?.changes), group: e.passive?.group ?? "", one: e.passive?.one ?? "",
    ...(kept ? { kept } : {}),
  });
}

/** The kind that asks for most of what an entry holds. */
function typeOf(e: JsonEntry): EntryType {
  if (e.kind === "attack") return "attack";
  if (e.kind === "initiative") return "initiative";
  if (e.parts?.length) return "skill";
  if (e.use || e.formulas?.use || e.cost?.length || e.passive?.changes) return "power";
  if (e.max !== undefined || e.formulas?.max) return "resource";
  const value = e.formulas?.value ?? e.value;
  if (value === undefined && (e.roll || e.formulas?.roll)) return "roll";
  if (typeof value === "number" || (typeof value === "string" && (NUMBER.test(value) || value.trim().startsWith("=")))) return "number";
  return "text";
}

// ---------------------------------------------------------------- ready-made blocks
export type SectionBlock = "empty" | "attributes" | "resources" | "attacks" | "skills";
export const SECTION_BLOCKS: SectionBlock[] = ["empty", "attributes", "resources", "attacks", "skills"];

/**
 * A section ready to fill. `words` are the names in the page's language: the six attributes (each a roll, "+0": the table's main
 * dice plus it, and its number in formulas), the resources, a first attack and skills (attribute + a training box + others).
 */
export function sectionBlock(b: SectionBlock, words: { title: string; attributes: string[]; resources: string[]; attack: string; skills: string[]; training: string; other: string }): DraftSection {
  switch (b) {
    case "attributes":
      return newSection(words.title, words.attributes.map(a => startEntry("roll", a)), 3);
    case "resources":
      return newSection(words.title, words.resources.map(r => startEntry("resource", r)));
    case "attacks":
      return newSection(words.title, [startEntry("attack", words.attack)], 1);
    case "skills":
      return newSection(words.title, words.skills.map(s => skillEntry(s, words.attributes[0] ?? "", words.training, words.other)));
    default:
      return newSection(words.title);
  }
}

/** A skill: an attribute's number, a training box worth 2, and anything else. */
export const skillEntry = (label: string, attribute: string, training: string, other: string) => newEntry("skill", {
  label, parts: [newPart({ label: attribute.slice(0, 3).toUpperCase(), of: attribute }), newPart({ label: training, value: "2", check: true }), newPart({ label: other, value: "0" })],
});

/** Moves item `i` of a list one place (`by` -1 or 1); the list as it was when it can't go further. */
export function moved<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

// ---------------------------------------------------------------- the Layout tab
/** The sections the sheet will show (an empty one without a title isn't written), by their place in the draft. */
export const shownSections = (d: Draft): number[] => d.sections.flatMap((s, i) => (s.title.trim() || s.entries.some(e => e.label.trim()) ? [i] : []));
/** The list with one taken out and put before another (`before` at the length: last). */
export function movedBefore<T>(list: T[], from: number, before: number): T[] {
  if (from === before || from + 1 === before || !list[from]) return list;
  const out = list.filter((_, i) => i !== from);
  out.splice(before > from ? before - 1 : before, 0, list[from]!);
  return out;
}
/** The draft with another sheet's looks: its own, and those of its sections where one here has the same title. */
export function withLookOf(d: Draft, sheet: JsonSheet): Draft {
  const looks = new Map(sheet.sections.map(s => [nameKey(s.title), s.look]));
  return { ...d, look: sheet.look, sections: d.sections.map(s => ({ ...s, look: looks.get(nameKey(s.title)) })) };
}

const tabKey = (s: DraftSection) => nameKey(s.tab ?? "");
/** The sheet's tabs, in the order it shows them: as its sections first name them. */
export function tabNames(d: Draft): string[] {
  const out = new Map<string, string>();
  for (const i of shownSections(d)) { const s = d.sections[i]!, k = tabKey(s); if (k && !out.has(k)) out.set(k, s.tab!.trim()); }
  return [...out.values()];
}
/** One tab with another name, in all its sections; the name of another tab makes them one. */
export function renamedTab(d: Draft, from: string, to: string): Draft {
  const name = tabNames(d).find(x => nameKey(x) === nameKey(to) && nameKey(x) !== nameKey(from)) ?? to.trim();
  return name ? { ...d, sections: d.sections.map(s => (tabKey(s) === nameKey(from) ? { ...s, tab: name } : s)) } : d;
}
/** The tabs in this order. A tab's sections keep their order, and their place among those seen on every tab; only a tab's first
 *  goes further up when one of those stood between it and the tab that now comes after. */
export function withTabOrder(d: Draft, tabs: string[]): Draft {
  const order = tabs.map(x => nameKey(x)), gap = new Map<DraftSection, number>(), first = new Map<string, DraftSection>(), shown = new Set(shownSections(d).map(i => d.sections[i]!));
  const all = d.sections.filter(s => !order.includes(tabKey(s)));
  let before = 0;                                            // how many of `all` stand before it
  for (const s of d.sections) {
    if (!order.includes(tabKey(s))) { before++; continue; }
    gap.set(s, before);
    if (shown.has(s) && !first.has(tabKey(s))) first.set(tabKey(s), s);
  }
  for (let k = order.length - 2; k >= 0; k--) {
    const mine = first.get(order[k]!), next = first.get(order[k + 1]!);
    if (mine && next) gap.set(mine, Math.min(gap.get(mine)!, gap.get(next)!));
  }
  const at = (n: number) => [...gap].filter(([, g]) => g === n).map(([s]) => s).sort((a, b) => order.indexOf(tabKey(a)) - order.indexOf(tabKey(b)));
  return { ...d, sections: [...all.flatMap((s, n) => [...at(n), s]), ...at(all.length)] };
}
