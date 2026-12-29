// SheetPreview.tsx — a sheet as the tables show it (the same look as the profile's sheet window), only to look at: what the workshop
// is making, or a sheet on the shelf. Formulas show what they come to; one that can't be worked out is marked, with why.
import { useEffect, useMemo, useState, type HTMLAttributes, type ReactNode } from "react";
import { useT } from "../i18n/i18n";
import { isOff, liveSheet, type JsonSheet, type SheetRules } from "../shared/sheet/json";
import { withEdits } from "../shared/sheet/jsonEdits";
import { AttackNotes, changesNote, partsText, wrongText } from "../ui/sheets/JsonSheetForm";
import { SheetList, SheetTable, fieldTag, opens, type TableRow } from "../ui/sheets/SheetTable";
import { Sections, sectionDrawn, sheetDrawn } from "../ui/sheets/Looked";
import { useSheetTabs } from "../ui/sheets/SheetTabs";
import { SheetNotes } from "../ui/sheets/SheetNotes";

/** What the Layout tab adds to a section: to be picked, dragged, resized (`inside`: what it draws in it). */
export type Frame = (i: number) => HTMLAttributes<HTMLElement> & { inside?: ReactNode };

/** `rules`: the system's action kinds and lists, for sections of a kind and columns from a list. `at`: the section picked, whose
 *  tab is opened. */
export function SheetPreview({ sheet: read, rules, frame, at }: { sheet: JsonSheet; rules?: SheetRules; frame?: Frame; at?: number }) {
  const t = useT();
  const sheet = useMemo(() => liveSheet(withEdits(read, {}, rules), []).sheet, [read, rules]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const flip = (k: string) => setOpen(o => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; });
  const tabs = useSheetTabs(sheet, { find: !frame, writing: true }), tabAt = at === undefined ? undefined : sheet.sections[at]?.tab;
  useEffect(() => { if (tabAt) tabs.go(tabAt); }, [at, tabAt]);
  return (
    <div {...sheetDrawn(sheet)}>
      <h2>{sheet.name}{sheet.system && <small> · {sheet.system}</small>}</h2>
      {tabs.bar}
      <Sections of={sheet}>
      {sheet.sections.map((s, i) => {
        const shownNow = tabs.rows(s);
        if (!shownNow) return null;
        const rows: TableRow[] = shownNow.map(e => {
          const k = `${i}.${s.entries.indexOf(e)}`, shown = open.has(k), box = e.parts?.find(p => p.check && p.on) ?? e.parts?.find(p => p.check);
          return { key: k, e, open: shown,
            headProps: { className: isOff(e) ? "json-off" : undefined },
            head: <>
              {e.say && <span className="json-say" title={t("sheets.sendToChat")}>💬</span>}
              {e.check && <span className={e.on ? "json-box on" : "json-box"}>{e.on ? "●" : "○"}</span>}
              {box && <span className={box.on ? "json-box on" : "json-box"} title={box.label}>{box.on ? "●" : "○"}</span>}
              {opens(s, e) ? (
                <button type="button" className="json-about-toggle" aria-expanded={shown} title={t(shown ? "sheets.hideText" : "sheets.showText")} onClick={() => flip(k)}>
                  {shown ? "▾" : "▸"} {e.label}
                </button>
              ) : e.label}
            </>,
            bodyProps: { className: [e.wrong ? "json-wrong" : "", isOff(e) ? "json-off" : ""].filter(Boolean).join(" ") || undefined,
              title: [e.parts && partsText(sheet, e.parts), ...Object.values(e.formulas ?? {}), e.wrong && wrongText(e.wrong), changesNote(e)].filter(Boolean).join("\n") || undefined },
            body: <>
              {!e.parts && e.value !== undefined && <span>{fieldTag(s, "value")}{e.value}{e.max !== undefined && ` / ${e.max}`}</span>}
              {e.value === undefined && e.max !== undefined && <span>{fieldTag(s, "max")}{e.max}</span>}
              {e.roll !== undefined && e.roll !== "" && <span className="json-roll">{fieldTag(s, "roll")}{e.roll}</span>}
              {e.kind === "attack" && e.damage && <span className="json-roll">{fieldTag(s, "damage")}⚔ {e.damage}</span>}
              {(e.use || e.formulas?.use) && <span className="json-roll">{fieldTag(s, "use")}{e.use ?? e.formulas?.use}</span>}
              {e.kind === "attack" && <AttackNotes entry={e} />}
            </> };
        });
        const drawn = sectionDrawn(sheet, s.look), { inside, className, ...framed } = frame?.(i) ?? {};
        return (
          <section key={i} {...framed} {...drawn} className={[drawn.className, className].filter(Boolean).join(" ")}>
            {inside}
            {s.title && <h3>{s.title}</h3>}
            {s.fields?.length ? <SheetTable section={s} rows={rows} /> : <SheetList section={s} rows={rows} />}
          </section>
        );
      })}
      {tabs.notes && <SheetNotes value={sheet.notes ?? ""} drawn={sectionDrawn(sheet, undefined, true)} />}
      </Sections>
    </div>
  );
}
