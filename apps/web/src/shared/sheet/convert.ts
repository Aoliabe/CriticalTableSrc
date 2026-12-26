// convert.ts — a JSON character file as a sheet, through the converters given (a table's, or the system workshop's draft), and
// the names a sheet offers a system's rules: its rolls and its other numbers.
import { convertersFor, type SheetConverter, type TokenKind } from "@criticaltable/shared";
import { t as tr } from "../../i18n/i18n";
import { ConverterError, runConverter } from "./converter";
import { SHEET_FORMAT, numberOnSheet, parseSheetJson, type JsonSheet } from "./json";

/** CriticalTable's other JSON files, which no converter turns into a sheet: what to say when one is picked as a sheet. */
const OTHER_FILES: Record<string, string> = {
  "criticaltable-system": "sheets.isSystem",
  "criticaltable-effects": "sheets.isEffects",
  "criticaltable-scene": "sheets.isScene",
};

/** `by`: the converter that made it, and `json`: what it wrote (neither for a sheet that needed none). */
export type Converted = { sheet: JsonSheet; by?: string; json?: string };

/**
 * A JSON character file as a sheet: one already written as a "criticaltable-sheet" as it is; any other (a Roll20 export…) through
 * `converters`, run sealed off (converter.ts). They're tried in order: one whose `accepts(data)` says no is passed over, one that
 * fails lets the next try; the first that gives a sheet reads it (`by`).
 */
export async function convertWith(converters: SheetConverter[], text: string, kind?: TokenKind): Promise<Converted> {
  let raw: any;
  try { raw = JSON.parse(text.replace(/^﻿/, "")); } catch { throw new Error(tr("sheets.notJson")); }
  if (raw?.format === SHEET_FORMAT) return { sheet: parseSheetJson(text) };
  const other = OTHER_FILES[String(raw?.format)];
  if (other) throw new Error(tr(other));
  if (!converters.length) throw new Error(tr(Array.isArray(raw?.attribs) ? "sheets.isRoll20" : raw?.format === "pdf-form" ? "sheets.noConverterTook" : "sheets.noConverter"));
  const failed: string[] = [];
  for (const c of convertersFor(converters, kind)) {            // those meant for this kind of token first
    let out: string;
    try { out = await runConverter(c.code, raw); }
    catch (err) {
      if (err instanceof ConverterError && err.skipped) continue;
      const why = err instanceof ConverterError ? (err.message === "timeout" ? tr("sheets.converterSlow") : err.message) : String(err);
      failed.push(tr("sheets.converterFailed", { name: c.name, why }));
      continue;
    }
    try { return { sheet: parseSheetJson(out), by: c.name, json: out }; }
    catch (err) { failed.push(tr("sheets.converterFailed", { name: c.name, why: (err as Error).message })); }
  }
  throw new Error(failed.length ? failed.join(" ") : tr("sheets.noConverterTook"));
}

/** The names of the numbers on a JSON sheet that aren't rolls (attributes, defenses): the System may add them to a roll. */
export const numbersOfSheet = (sheet: JsonSheet): string[] =>
  sheet.sections.flatMap(s => s.entries)
    .filter(e => !e.roll && e.kind !== "attack" && (e.value !== undefined && e.value !== "" || !!e.parts?.length || !!e.formulas)
                 && numberOnSheet(sheet, e.label) !== undefined)
    .map(e => e.label.trim());
