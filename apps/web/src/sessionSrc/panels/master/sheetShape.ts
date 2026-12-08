// sheetShape.ts — Game master panel → System → Sheets: a character file read to learn a sheet's shape (its fields, lists and
// rolls). For now only read and summed up; nothing is kept. Plan: memory.md, "Plan: sheet standards from JSON".
// A Roll20 character export ({schema_version, type, character: {attribs, abilities}}) or any plain JSON object of values.
import { libPreview } from "../../../shared/libCache";
import { isScript } from "../../../shared/library";
import { t } from "../../../i18n/i18n";

export const SHEET_FILE_BYTES = 2 * 1024 * 1024;

export type SheetShape = {
  /** where the file came from: "roll20" or "plain" */
  from: "roll20" | "plain";
  /** the character's or the file's name */
  name: string;
  /** single fields (Roll20: attribs outside repeating sections) */
  fields: number;
  /** of them, those with a max (likely resources: HP, mana…) */
  withMax: string[];
  /** repeating lists (attacks, spells…) */
  lists: string[];
  /** macros / abilities */
  rolls: number;
  /** the file as it came, to try the table's converter on */
  text?: string;
};

type Attrib = { name?: unknown; current?: unknown; max?: unknown };

export function readSheetShape(text: string, title: string): SheetShape | null {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return null; }
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const c = (j as { character?: { name?: unknown; attribs?: unknown; abilities?: unknown } }).character;
  if (c && Array.isArray(c.attribs)) {
    const attribs = (c.attribs as Attrib[]).filter(a => typeof a?.name === "string");
    const names = new Set<string>(), lists = new Set<string>(), withMax = new Set<string>();
    for (const a of attribs) {
      const n = a.name as string;
      const rep = /^repeating_([^_]+)_/.exec(n);
      if (rep) { lists.add(rep[1]!); continue; }
      if (n.startsWith("_")) continue;                       // Roll20's own (list order…)
      names.add(n);
      if (a.max !== "" && a.max !== null && a.max !== undefined) withMax.add(n);
    }
    return { from: "roll20", name: typeof c.name === "string" ? c.name : title, fields: names.size, withMax: [...withMax],
             lists: [...lists], rolls: Array.isArray(c.abilities) ? c.abilities.length : 0 };
  }
  const flat = Object.entries(j as Record<string, unknown>);
  if (!flat.length) return null;
  return { from: "plain", name: typeof (j as { name?: unknown }).name === "string" ? (j as { name: string }).name : title,
           fields: flat.filter(([, v]) => v === null || typeof v !== "object").length, withMax: [],
           lists: flat.filter(([, v]) => Array.isArray(v)).map(([k]) => k), rolls: 0 };
}

export async function readSheetDropped(file: File): Promise<SheetShape> {
  if (file.size > SHEET_FILE_BYTES) throw new Error(t("sheetStd.notSheet"));
  const text = await file.text(), read = readSheetShape(text, file.name.replace(/\.(json|txt)$/i, ""));
  if (!read) throw new Error(t("sheetStd.notSheet"));
  return { ...read, text };
}

/** A converter script kept in the library (or picked from a cloud or a link): its text. */
export async function readScriptFromLibrary(assetId: number, title: string): Promise<string> {
  if (!isScript(title)) throw new Error(t("sheetStd.notScript"));
  const r = await fetch(libPreview(assetId), { cache: "no-store" });
  if (!r.ok) throw new Error(t("sheetStd.couldNotRead"));
  return r.text();
}

export async function readSheetFromLibrary(assetId: number, title: string): Promise<SheetShape> {
  const r = await fetch(libPreview(assetId), { cache: "no-store" });
  if (!r.ok) throw new Error(t("sheetStd.couldNotRead"));
  const text = await r.text(), read = readSheetShape(text, title);
  if (!read) throw new Error(t("sheetStd.notSheet"));
  return { ...read, text };
}
