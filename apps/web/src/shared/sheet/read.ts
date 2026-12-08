// read.ts — the fields of a PDF, as they're seen on its pages. Its own scripts never run: they're only looked at, for which fields
// add up others.
import type { PDFDocumentProxy } from "pdfjs-dist";
import { decimalsOf, simpleFormula } from "./form";
import type { SheetField, SheetInput, SheetWord } from "./types";

/** The fields a formula names. */
export function namesIn(script: string): string[] {
  return [...new Set([...script.matchAll(/getField\(\s*["']([^"']+)["']/g), ...script.matchAll(/["']([^"'\n]{1,80})["'](?=\s*[,)])/g)].map(m => m[1]!))];
}

/** Whose sheet it is, if it has a field for that. */
export const nameOn = (fields: SheetField[]) =>
  fields.find(f => /^(nome|name|character ?name|pc ?name|nome (do|da) personagem|personagem|nombre)\b/i.test(f.name.replace(/[_.]+/g, " ").trim()) && /\p{L}/u.test(f.text) && f.text.length <= 60)?.text ?? null;

const ALIGN = ["left", "center", "right"] as const;
const hex = (rgb: ArrayLike<number> | undefined) => (rgb && rgb.length >= 3 ? `#${[0, 1, 2].map(i => Math.round(rgb[i]!).toString(16).padStart(2, "0")).join("")}` : "#000000");
const one = (v: unknown) => ([] as unknown[]).concat(v ?? [])[0];

/** What can be written in a widget, or null. */
function inputOf(a: any, page: number, value: string, calculate: string, format: string): SheetInput | null {
  const base = {
    id: String(a.id), name: a.fieldName as string, page, rect: a.rect, readOnly: !!a.readOnly || undefined,
    align: ALIGN[a.textAlignment as number] ?? "left", size: Number(a.defaultAppearanceData?.fontSize) || 0, color: hex(a.defaultAppearanceData?.fontColor),
  } as const;
  if (a.fieldType === "Tx") {
    const formula = simpleFormula(calculate) ?? undefined, decimals = decimalsOf(format);
    return { ...base, type: "text", value, multiline: !!a.multiLine || undefined, maxLen: a.maxLen || undefined, comb: !!a.comb || undefined,
             ...(formula ? { formula } : {}), ...(decimals !== undefined ? { decimals } : {}) };
  }
  if (a.fieldType === "Ch") {
    const options = ((a.options ?? []) as any[]).map(o => ({ value: String(o.exportValue ?? o.displayValue ?? ""), label: String(o.displayValue ?? o.exportValue ?? "") }));
    return { ...base, type: "choice", value: String(one(a.fieldValue) ?? ""), options };
  }
  if (a.fieldType === "Btn" && a.checkBox) return { ...base, type: "check", value: a.fieldValue != null && a.fieldValue !== "Off" && (!a.exportValue || a.fieldValue === a.exportValue) };
  if (a.fieldType === "Btn" && a.radioButton && a.buttonValue != null) {
    const v = a.fieldValue == null || a.fieldValue === "Off" ? "" : String(a.fieldValue);
    return { ...base, type: "radio", value: v, on: String(a.buttonValue) };
  }
  return null;
}

/** "10" shown, though "2" is saved: what's shown; the saved one when it says the same with its lines. */
const valueOf = (shown: string, saved: string) => (shown.replace(/\s+/g, " ") === saved.replace(/\s+/g, " ").trim() ? saved : shown || saved);

export async function readSheet(doc: PDFDocumentProxy): Promise<{ fields: SheetField[]; words: SheetWord[]; inputs: SheetInput[] }> {
  const fields: SheetField[] = [], words: SheetWord[] = [], inputs: SheetInput[] = [];
  const formulas = new Map<string, string>(), formats = new Map<string, string>();
  for (const [name, list] of (await doc.getFieldObjects() ?? new Map()) as Map<string, any[]>) {
    formulas.set(name, list.flatMap(f => f.actions?.get("Calculate") ?? []).join(" "));
    formats.set(name, list.flatMap(f => f.actions?.get("Format") ?? []).join(" "));
  }
  for (let p = 0; p < doc.numPages; p++) {
    const page = await doc.getPage(p + 1);
    for (const a of await page.getAnnotations({ intent: "display" }) as any[]) {
      const [x1, y1, x2, y2] = a.rect ?? [0, 0, 0, 0];
      if (a.subtype !== "Widget" || a.hidden || x2 - x1 < 3 || y2 - y1 < 3 || !a.fieldName) continue;
      const writing = a.fieldType === "Tx" || a.fieldType === "Ch";
      if (!writing && a.fieldType !== "Btn") continue;
      if (inputs.some(f => f.page === p && f.name === a.fieldName && f.rect[0] === x1 && f.rect[1] === y1 && f.on === (a.buttonValue == null ? undefined : String(a.buttonValue)))) continue;      // twice in the same place
      const lines = (a.textContent as string[] | undefined) ?? [], savedAll = ([] as unknown[]).concat(a.fieldValue ?? []);
      const shown = lines.join(" ").trim(), saved = savedAll.join(" ").trim();
      const input = inputOf(a, p, a.fieldType === "Tx" ? valueOf(lines.join("\n").trim(), savedAll.join("\n")) : saved,
                            formulas.get(a.fieldName) ?? "", formats.get(a.fieldName) ?? "");
      if (input) inputs.push(input);
      if (writing) fields.push({ name: a.fieldName, page: p, rect: [x1, y1, x2, y2], text: shown || saved, uses: namesIn(formulas.get(a.fieldName) ?? "") });
    }
    for (const t of (await page.getTextContent()).items as any[])
      if (t.str?.trim() && Math.abs(t.transform[1]) < 0.01) words.push({ page: p, text: t.str, x: t.transform[4], y: t.transform[5], w: t.width, h: t.height, font: t.fontName });
  }
  // only names of fields count as used
  const known = new Set(fields.map(f => f.name));
  for (const f of fields) f.uses = f.uses.filter(n => known.has(n) && n !== f.name);
  return { fields, words, inputs };
}
