// SheetTable.tsx — a JSON sheet's section with columns (`fields`: Item | Peso | Custo), shown as a table: each entry a row, its
// usual value and rolls in the second column when the section has any, its first INLINE cells after them; the other cells and
// its description open under the row. A total column is added up at the bottom. Used at the tables and in the workshop.
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { LABELED, type JsonEntry, type JsonField, type JsonSection, type Labeled } from "../../shared/sheet/json";
import { t as tr } from "../../i18n/i18n";
import { wrongText } from "./JsonSheetForm";
import { ModList, ModNames } from "./Mods";

/** How many columns fit in a row; the rest open under it. */
export const INLINE = 4;

/** A cell as shown: "?" for a formula that can't be worked out, ●/○ for a box. */
export function cellText(e: JsonEntry, f: JsonField): string {
  if (e.cellWrong?.[f.name]) return "?";
  const v = e.cells?.[f.name];
  if (f.type === "check") return v === true ? "●" : "○";
  return v === undefined ? "" : String(v);
}
/** The columns past INLINE this entry fills: what opens under its row. Where it's written (`writes`), also an empty one that picks
 *  another row (a bow's arrows), when there's any to pick. */
export const moreCells = (s: Pick<JsonSection, "fields">, e: JsonEntry, writes = false) =>
  (s.fields ?? []).slice(INLINE).filter(f => (f.type === "check" ? e.cells?.[f.name] === true : cellText(e, f) !== "" || (writes && !!f.row && !!f.options?.length)));
/** Whether there's more of it to open: its description, where it comes from, the columns past INLINE. */
export const opens = (s: Pick<JsonSection, "fields">, e: JsonEntry, writes = false) => !!e.text || !!e.source || !!e.mods?.length || moreCells(s, e, writes).length > 0;
const SourceLine = ({ e }: { e: JsonEntry }) => (e.source ? <small className="json-source">{e.source}</small> : null);
/** The section's entries show a value or rolls besides their columns. */
const hasMain = (s: JsonSection) => s.entries.some(e => e.value !== undefined || e.max !== undefined || e.roll || e.kind === "attack" || e.parts || e.use || (e.action && !s.kind) || e.formulas);

/** A field's own name in this section ("Bônus" for the roll), before its value; in a table it heads the column instead. */
export function fieldTag(s: Pick<JsonSection, "labels" | "fields">, k: Labeled): ReactNode {
  const l = s.labels?.[k];
  return l && !s.fields?.length ? <small className="json-field-label">{l} </small> : null;
}
/** The names a table's value column goes by. */
const mainHead = (s: JsonSection) => LABELED.map(k => s.labels?.[k]).filter(Boolean).join(" · ");

type Attrs = HTMLAttributes<HTMLTableCellElement>;
/** `mods`: what's on it, where it's written (what it's opened for, when there's nothing else). `about`: what shows for the description when open, in place of its text (the sheet's own editor for it). */
export type TableRow = { key: string; e: JsonEntry; head: ReactNode; headProps?: Attrs; body: ReactNode; bodyProps?: Attrs; open: boolean; about?: ReactNode; mods?: ReactNode };

/** A section without columns: label and value side by side, up to `columns` pairs a row; fewer when the section is narrow
 *  (a small float window: jsonSheet.css asks the section's own width, not the screen's). */
export function SheetList({ section: s, rows, after }: { section: JsonSection; rows: TableRow[]; after?: ReactNode }) {
  const cols = Math.max(1, Math.min(6, s.columns ?? 2));
  return (<>
    <dl className={cols > 2 ? "json-wide" : undefined} style={{ "--cols": cols } as CSSProperties}>
      {rows.map(r => [
        <dt key={`t${r.key}`} {...r.headProps}>{r.head}</dt>,
        <dd key={`d${r.key}`} {...r.bodyProps}>{r.body}</dd>,
        r.open && (r.e.text || r.e.source) ? <dd key={`x${r.key}`} className="json-about">{r.about ?? r.e.text}<SourceLine e={r.e} /></dd> : null,
      ])}
    </dl>
    {after}
  </>);
}

/** `cell`: what's shown in a cell in place of its text (where it's written), or nothing for its text. `after`: under the rows. */
export function SheetTable({ section: s, rows, cell: edit, after }: { section: JsonSection; rows: TableRow[]; cell?: (e: JsonEntry, f: JsonField) => ReactNode; after?: ReactNode }) {
  const fields = s.fields ?? [], inline = fields.slice(0, INLINE), main = hasMain(s);
  const width = 1 + (main ? 1 : 0) + inline.length;
  const totals = fields.filter(f => f.total), later = totals.filter(f => !inline.includes(f));
  const cell = (e: JsonEntry, f: JsonField) => {
    const wrong = e.cellWrong?.[f.name], formula = e.cellFormulas?.[f.name];
    return (
      <td key={f.name} className={[f.type === "number" || f.type === "check" ? "json-num" : "", wrong ? "json-wrong" : ""].filter(Boolean).join(" ") || undefined}
          title={wrong ? wrongText(wrong) : formula}>{edit?.(e, f) ?? cellText(e, f)}</td>
    );
  };
  return (
    <div className="json-table-wrap">
      <table className="json-table">
        <thead>
          <tr><th />{main && <th>{mainHead(s)}</th>}{inline.map(f => <th key={f.name} className={f.type === "number" || f.type === "check" ? "json-num" : undefined}>{f.name}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const more = moreCells(s, r.e, !!edit);
            return [
              <tr key={r.key}>
                <td {...r.headProps} className={["json-row-head", r.headProps?.className].filter(Boolean).join(" ")}>{r.head}{!r.open && <ModNames e={r.e} />}</td>
                {main && <td {...r.bodyProps}>{r.body}</td>}
                {inline.map(f => cell(r.e, f))}
              </tr>,
              r.open && (opens(s, r.e, !!edit) || r.mods) ? (
                <tr key={`${r.key}+`} className="json-about-row">
                  <td colSpan={width}>
                    {more.length > 0 && <div className="json-more">{more.map(f => <span key={f.name}><b>{f.name}</b> {edit?.(r.e, f) ?? cellText(r.e, f)}</span>)}</div>}
                    {r.mods ?? <ModList e={r.e} />}
                    {(r.e.text || r.e.source) && <div className="json-about">{r.about ?? r.e.text}<SourceLine e={r.e} /></div>}
                  </td>
                </tr>
              ) : null,
            ];
          })}
        </tbody>
        {totals.length > 0 && (
          <tfoot>
            <tr>
              <td className="json-row-head">{tr("sheets.total")}{later.map(f => <span key={f.name} className="json-more-total"> · {f.name} {s.totals?.[f.name] ?? 0}</span>)}</td>
              {main && <td />}
              {inline.map(f => <td key={f.name} className="json-num">{f.total ? s.totals?.[f.name] ?? 0 : ""}</td>)}
            </tr>
          </tfoot>
        )}
      </table>
      {after}
    </div>
  );
}
