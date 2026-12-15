// SheetPreview.tsx — a sheet as the tables show it (the same look as the profile's sheet window), only to look at: what the workshop
// is making, or a sheet on the shelf. Formulas show what they come to; one that can't be worked out is marked, with why.
import { useMemo, useState } from "react";
import { useT } from "../i18n/i18n";
import { isOff, type JsonSheet, type SheetRules } from "../shared/sheet/json";
import { withEdits } from "../shared/sheet/jsonEdits";
import { AttackNotes, partsText, wrongText } from "../ui/sheets/JsonSheetForm";
import { SheetList, SheetTable, fieldTag, moreCells, type TableRow } from "../ui/sheets/SheetTable";

/** `rules`: the system's action kinds and lists, for sections of a kind and columns from a list. */
export function SheetPreview({ sheet: read, rules }: { sheet: JsonSheet; rules?: SheetRules }) {
  const t = useT();
  const sheet = useMemo(() => withEdits(read, {}, rules), [read, rules]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const flip = (k: string) => setOpen(o => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; });
  return (
    <div className="json-sheet">
      <h2>{sheet.name}{sheet.system && <small> · {sheet.system}</small>}</h2>
      {sheet.sections.map((s, i) => {
        const rows: TableRow[] = s.entries.map((e, j) => {
          const k = `${i}.${j}`, shown = open.has(k), box = e.parts?.find(p => p.check);
          return { key: k, e, open: shown,
            headProps: { className: isOff(e) ? "json-off" : undefined },
            head: <>
              {e.say && <span className="json-say" title={t("sheets.sendToChat")}>💬</span>}
              {e.check && <span className={e.on ? "json-box on" : "json-box"}>{e.on ? "●" : "○"}</span>}
              {box && <span className={box.on ? "json-box on" : "json-box"} title={box.label}>{box.on ? "●" : "○"}</span>}
              {e.text || moreCells(s, e).length ? (
                <button type="button" className="json-about-toggle" aria-expanded={shown} title={t(shown ? "sheets.hideText" : "sheets.showText")} onClick={() => flip(k)}>
                  {shown ? "▾" : "▸"} {e.label}
                </button>
              ) : e.label}
            </>,
            bodyProps: { className: [e.wrong ? "json-wrong" : "", isOff(e) ? "json-off" : ""].filter(Boolean).join(" ") || undefined,
              title: [e.parts && partsText(sheet, e.parts), ...Object.values(e.formulas ?? {}), e.wrong && wrongText(e.wrong)].filter(Boolean).join("\n") || undefined },
            body: <>
              {!e.parts && e.value !== undefined && <span>{fieldTag(s, "value")}{e.value}{e.max !== undefined && ` / ${e.max}`}</span>}
              {e.value === undefined && e.max !== undefined && <span>{fieldTag(s, "max")}{e.max}</span>}
              {e.roll !== undefined && e.roll !== "" && <span className="json-roll">{fieldTag(s, "roll")}{e.roll}</span>}
              {e.kind === "attack" && e.damage && <span className="json-roll">{fieldTag(s, "damage")}⚔ {e.damage}</span>}
              {(e.use || e.formulas?.use) && <span className="json-roll">{fieldTag(s, "use")}{e.use ?? e.formulas?.use}</span>}
              {e.kind === "attack" && <AttackNotes entry={e} />}
            </> };
        });
        return (
          <section key={i} className="json-section">
            {s.title && <h3>{s.title}</h3>}
            {s.fields?.length ? <SheetTable section={s} rows={rows} /> : <SheetList section={s} rows={rows} />}
          </section>
        );
      })}
      {sheet.notes && <section className="json-section"><p className="json-notes">{sheet.notes}</p></section>}
    </div>
  );
}
