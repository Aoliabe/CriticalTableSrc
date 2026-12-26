// What people said about the fields of a fillable sheet, where the rules (apps/web, shared/sheet) got them wrong. It's kept for the
// sheet's model: all sheets with the same fields.

/** "hit", "damage" and "critical" join into an attack with the others on their line. */
export const MARK_KINDS = ["none", "d20", "dice", "initiative", "hit", "damage", "critical"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];
export type Mark = { kind: MarkKind; label?: string };
/** By the field's name. */
export type Marks = Record<string, Mark>;

/** A model: a fingerprint of its fields' names. */
export const SHEET_MODEL = /^[a-f0-9]{64}$/;
export const MARKS = { most: 500, name: 200, label: 60 } as const;

/** Null when it isn't one. */
export function cleanMark(raw: any): Mark | null {
  if (!raw || !(MARK_KINDS as readonly unknown[]).includes(raw.kind)) return null;
  const label = typeof raw.label === "string" ? raw.label.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, MARKS.label) : "";
  return label ? { kind: raw.kind, label } : { kind: raw.kind };
}

// ------------------------------------------------------------------ what's typed in a sheet
/** Of a field: its text, or whether its box is ticked. Radio buttons keep the value of the one that's picked. */
export type SheetValue = string | boolean;
/** By the field's name; a field that isn't there shows what the PDF says. */
export type SheetValues = Record<string, SheetValue>;
/** fields: at most on one sheet; text: of one field; size: of all of them, as JSON */
export const SHEET_VALUES = { fields: 3000, text: 4000, size: 300_000 } as const;
/** A sheet a converter made, kept beside its character: what's kept of it, and by whom it was made. `size`: of its text. */
export type SheetShadow = { sheet: string; by: string };
export const SHEET_SHADOW = { size: 1_000_000, by: 80 } as const;

/** A change of some fields (null: back to what the PDF says); null when it isn't one. */
export function cleanSheetChange(raw: any): Record<string, SheetValue | null> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, SheetValue | null> = {}, names = Object.keys(raw);
  if (!names.length || names.length > SHEET_VALUES.fields) return null;
  for (const name of names) {
    const v = raw[name];
    if (!name.trim() || name.length > MARKS.name || name === "__proto__") return null;
    if (v === null || typeof v === "boolean") out[name] = v;
    else if (typeof v === "string") out[name] = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").slice(0, SHEET_VALUES.text);
    else return null;
  }
  return out;
}

/** An attack, as a sheet has it. Its damage is rolled apart, when it's asked for. */
export type Attack = { label: string; /** the label its damage goes by, when it's another */ of?: string; /** "1d20+7" */ hit: string; /** a critical from this number on, and what it multiplies */ threat: number; times: number };
/** The damage of the attack with that label. */
export type AttackDamage = { label: string; /** "1d8+4" */ damage: string };
