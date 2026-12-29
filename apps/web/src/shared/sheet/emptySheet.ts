// emptySheet.ts — a table's model sheet made from a filled one (a sample character, or what a converter made of one): the same
// sections with their whole setup (columns, kinds, names, looks), fields and totals, with nothing of that character's in them. Sections that are the character's own lists (attacks,
// powers, spells, gear) come out with no entries, for each player to fill. The master can say otherwise per section.
import { SHEET_FORMAT, type JsonEntry, type JsonPart, type JsonSection, type JsonSheet } from "./json";

const NUMBER = /^[+-]?\d+(\.\d+)?$/;

/**
 * A list of the character's own things rather than a sheet's fixed fields: its entries are actions of a kind, players add to it
 * (unless its lines add up, as skills do), any entry is an attack or has a description, or it's a long run of lines with nothing
 * to roll or count (an inventory).
 */
export function isOwnList(s: JsonSection): boolean {
  if (s.kind || (s.addable && !s.entries.some(e => e.parts))) return true;
  if (s.entries.some(e => e.kind === "attack" || e.damage || e.text || e.use || e.action || e.formulas?.use)) return true;
  return s.entries.length > 12 && !s.entries.some(e => e.roll || e.parts || e.max !== undefined || typeof e.value === "number");
}

/** The entry with nothing written in it: numbers at 0, a total's boxes off, words and cells gone; what it adds up from stays. */
function blank(e: JsonEntry): JsonEntry {
  const out: JsonEntry = { label: e.label };
  if (e.kind) out.kind = e.kind;
  if (typeof e.value === "number") out.value = 0;
  else if (typeof e.value === "string" && NUMBER.test(e.value.trim())) out.value = "0";
  if (e.max !== undefined) out.max = 0;
  if (e.parts) out.parts = e.parts.map((p): JsonPart => (p.of ? { label: p.label, of: p.of }
    : { label: p.label, value: 0, ...(p.formula ? { formula: p.formula } : {}), ...(p.check ? { check: true, on: false } : {}) }));
  else if (e.roll) out.roll = "+0";
  if (e.kind === "attack") out.roll = "+0";
  // a formula is the sheet's, not the character's (Defesa = 10+%Destreza…): it stays, written in its field
  for (const [f, v] of Object.entries(e.formulas ?? {})) if (v) (out as Record<string, unknown>)[f] = v;
  if (e.cellFormulas) out.cells = { ...e.cellFormulas };
  // that it has a box, and whether it starts counting, is the sheet's too: left out, the box would be gone
  if (e.check) { out.check = true; out.on = !!e.on; }
  if (e.say) out.say = true;
  return out;
}

/** The section as it's set up, with these entries: only what's worked out (`totals`) is left out. */
function setUp({ entries: _, totals: _t, ...setup }: JsonSection, entries: JsonEntry[]): JsonSection {
  return { ...setup, entries };
}

/**
 * The sheet as a model: `keep` holds the indexes of the sections whose entries stay (emptied); the others come out with none.
 * Returns the file's contents (docs/character-sheet-json.md), named `name`.
 */
export function emptySheet(sheet: JsonSheet, name: string, keep: ReadonlySet<number>) {
  return {
    format: SHEET_FORMAT,
    name: name.trim() || sheet.name,
    ...(sheet.system ? { system: sheet.system } : {}),
    ...(sheet.look ? { look: sheet.look } : {}),
    ...(sheet.creation ? { creation: sheet.creation } : {}),
    sections: sheet.sections.map((s, i) => setUp(s, keep.has(i) ? s.entries.map(blank) : [])),
  };
}

/** The sections kept by default: those that aren't the character's own lists. */
export const keptByDefault = (sheet: JsonSheet) => new Set(sheet.sections.flatMap((s, i) => (isOwnList(s) ? [] : [i])));
