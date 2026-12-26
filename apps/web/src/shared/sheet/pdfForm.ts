// pdfForm.ts — a PDF sheet's fields as JSON, for a table's converter to make a sheet of (docs/sheet-converter-script.md).
import type { SheetValue } from "@criticaltable/shared";

/** `fields`: each field's value by its name in the PDF: text, or true/false for a box. */
export const pdfForm = (title: string, fields: Record<string, SheetValue>) => JSON.stringify({ format: "pdf-form", title, fields });
