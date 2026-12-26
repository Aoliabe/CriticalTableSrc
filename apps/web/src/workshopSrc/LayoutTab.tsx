// LayoutTab.tsx — the sheet workshop's Layout tab: the sheet large, as the tables will show it, and how it looks beside it. Click a
// section to pick it, drag it to another place, drag its right edge to make it narrower or wider; colours, text size and margins in
// the panel, for the whole sheet or the section picked; the sheet's tabs too. Only choices of shared/sheet/look.ts: the sheet's file keeps them.
import { useMemo, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { useT } from "../i18n/i18n";
import { ActionButton } from "../ui/ActionButton";
import { InlineNotice } from "../ui/InlineNotice";
import { useAction } from "../ui/useAction";
import { useLoad } from "../ui/useLoad";
import { nameOf } from "../shared/library";
import { nameKey } from "../shared/sheet/formula";
import type { JsonSheet } from "../shared/sheet/json";
import { FULL_WIDTH, MAX_ROWS, MIN_WIDTH, PLAIN, ROOMS, TEXT_SIZES, hasLook, lookOf, type Room, type SectionLook, type SheetLook, type TextSize } from "../shared/sheet/look";
import { Toolbar, type Props } from "./Builder";
import { movedBefore, renamedTab, shownSections, tabNames, withLookOf, withTabOrder, type Draft, type DraftSection } from "./draft";
import { myJsonFiles, readLibraryRules, readLibrarySheet, sheetOf } from "./files";
import { SheetPreview, type Frame } from "./SheetPreview";

/** How wide the preview is: all there is, a table's sheet window, a phone. */
const VIEWS = ["wide", "window", "phone"] as const;
type View = (typeof VIEWS)[number];

export function LayoutTab(props: Props) {
  const { draft, change } = props, t = useT();
  const [picked, setPicked] = useState<string | null>(null);                 // a section's key; nothing: the whole sheet
  const [view, setView] = useState<View>("wide");
  const rules = useLoad(async () => (draft.rules ? readLibraryRules(draft.rules.assetId, draft.rules.title) : null), [draft.rules?.assetId]);
  const read = useMemo((): { sheet?: JsonSheet; why?: string } => { try { return { sheet: sheetOf(draft) }; } catch (e) { return { why: (e as Error).message }; } }, [draft]);
  const shown = shownSections(draft), at = draft.sections.findIndex(s => s.key === picked), section = draft.sections[at];
  // those seen with the one picked: on its tab, or on every tab
  const beside = shown.filter(i => { const a = draft.sections[i]?.tab?.trim(), b = section?.tab?.trim(); return !a || !b || nameKey(a) === nameKey(b); });
  const setSection = (key: string, f: (l: SectionLook) => SectionLook) =>
    change(d => ({ ...d, sections: d.sections.map(s => (s.key === key ? { ...s, look: kept(f(s.look ?? {})) } : s)) }));
  const frame = useFrame({ draft, change, shown, picked, pick: setPicked, resize: (key, width) => setSection(key, l => ({ ...l, width })) });

  return (
    <div className="workshop-layout">
      <Toolbar {...props} />
      <div className="layout-page">
        <div className="layout-views" role="group" aria-label={t("workshop.layout.view")}>
          {VIEWS.map(v => <button key={v} type="button" className={v === view ? "grey-button btn-compact active" : "grey-button btn-compact"} aria-pressed={v === view} onClick={() => setView(v)}>{t(`workshop.layout.view.${v}`)}</button>)}
          <span className="workshop-small">{t("workshop.layout.hint")}</span>
        </div>
        <div className={`layout-sheet ${view}`} onClick={() => setPicked(null)}>
          {read.sheet ? <SheetPreview sheet={read.sheet} rules={rules.data ?? undefined} frame={frame} at={section ? shown.indexOf(at) : undefined} /> : <p className="empty-msg">{read.why}</p>}
        </div>
      </div>
      <aside className="layout-panel" aria-label={t("workshop.tab.layout")}>
        <label>{t("workshop.layout.of")}
          <select className="select-dropdown" value={section ? section.key : ""} onChange={e => setPicked(e.target.value || null)}>
            <option value="">{t("workshop.layout.whole")}</option>
            {shown.map(i => <option key={draft.sections[i]!.key} value={draft.sections[i]!.key}>{draft.sections[i]!.title.trim() || t("workshop.layout.untitled", { n: i + 1 })}</option>)}
          </select>
        </label>
        {section
          ? <>
              <TabOf key={`tab ${section.key}`} section={section} draft={draft} change={change} />
              <Choices key={section.key} look={section.look ?? {}} sheet={draft.look} section set={f => setSection(section.key, f)} />
              <div className="layout-row">
                <button type="button" className="grey-button btn-compact" disabled={beside[0] === at} onClick={() => change(d => ({ ...d, sections: movedBefore(d.sections, at, beside[beside.indexOf(at) - 1] ?? 0) }))}>← {t("workshop.layout.earlier")}</button>
                <button type="button" className="grey-button btn-compact" disabled={beside.at(-1) === at} onClick={() => change(d => ({ ...d, sections: movedBefore(d.sections, at, (beside[beside.indexOf(at) + 1] ?? at) + 1) }))}>{t("workshop.layout.later")} →</button>
              </div>
              <button type="button" className="grey-button" disabled={!section.look} onClick={() => setSection(section.key, () => ({}))}>{t("workshop.layout.resetSection")}</button>
            </>
          : <>
              <Tabs draft={draft} change={change} />
              <Choices key="sheet" look={draft.look ?? {}} set={f => change(d => ({ ...d, look: kept(f(d.look ?? {})) }))} />
              <CopyLook apply={s => change(d => withLookOf(d, s))} />
              <ActionButton className="grey-button" disabled={!hasLook(draft)} confirm={{ question: t("workshop.layout.resetAsk"), yes: t("workshop.layout.reset") }}
                            act={() => change(d => ({ ...d, look: undefined, sections: d.sections.map(s => ({ ...s, look: undefined })) }))}>{t("workshop.layout.reset")}</ActionButton>
            </>}
      </aside>
    </div>
  );
}

const NEW = "+", TAB_NAME = 24;                                  // the tabs' own values start with "="

/** The tab the section picked is on: one there is, all of them, or a new one. */
function TabOf({ section, draft, change }: { section: DraftSection } & Pick<Props, "draft" | "change">) {
  const t = useT(), tabs = tabNames(draft), now = tabs.find(x => nameKey(x) === nameKey(section.tab ?? ""));
  const [making, setMaking] = useState(false), [name, setName] = useState("");
  const put = (tab?: string) => change(d => ({ ...d, sections: d.sections.map(s => (s.key === section.key ? { ...s, tab } : s)) }));
  const dropped = useRef(false);                                   // Escape: leaving the box doesn't make the tab
  const make = () => {
    const typed = name.trim();
    if (typed && !dropped.current) put(tabs.find(x => nameKey(x) === nameKey(typed)) ?? typed);
    dropped.current = false;
    setMaking(false);
    setName("");
  };
  return (
    <>
      <label title={t("workshop.tabOf.hint")}>{t("workshop.tabOf")}
        <select className="select-dropdown" value={making ? NEW : now ? `=${now}` : ""} onChange={e => { setMaking(e.target.value === NEW); if (e.target.value !== NEW) put(e.target.value.slice(1) || undefined); }}>
          <option value="">{t("workshop.layout.everyTab")}</option>
          {tabs.map(x => <option key={x} value={`=${x}`}>{x}</option>)}
          <option value={NEW}>{t("workshop.layout.newTab")}</option>
        </select>
      </label>
      {making && (
        <div className="layout-tab">
          <input className="session-input-text" autoFocus maxLength={TAB_NAME} value={name} placeholder={t("workshop.layout.tabName")} aria-label={t("workshop.layout.tabName")}
                 onChange={e => setName(e.target.value)} onBlur={make}
                 onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { dropped.current = true; e.currentTarget.blur(); } }} />
        </div>
      )}
      {tabs.length === 1 && !draft.notes.trim() && <p className="layout-note">{t("workshop.layout.oneTab")}</p>}
    </>
  );
}

/** The sheet's tabs: their names and their order. */
function Tabs({ draft, change }: Pick<Props, "draft" | "change">) {
  const t = useT(), tabs = tabNames(draft);
  return (
    <div className="layout-tabs" role="group" aria-label={t("workshop.layout.tabs")}>
      <span>{t("workshop.layout.tabs")}</span>
      {tabs.map((x, i) => (
        <div key={x} className="layout-tab">
          <TabName name={x} rename={to => change(d => renamedTab(d, x, to))} />
          {([-1, 1] as const).map(step => {
            const says = t(step < 0 ? "workshop.moveUp" : "workshop.moveDown", { what: x });
            return <button key={step} type="button" className="je-tool" title={says} aria-label={says} disabled={!tabs[i + step]}
                           onClick={() => change(d => withTabOrder(d, movedBefore(tabNames(d), i, step < 0 ? i - 1 : i + 2)))}>{step < 0 ? "↑" : "↓"}</button>;
          })}
        </div>
      ))}
      {!tabs.length && <p className="layout-note">{t("workshop.layout.noTabs")}</p>}
    </div>
  );
}
function TabName({ name, rename }: { name: string; rename: (to: string) => void }) {
  const t = useT(), [typed, setTyped] = useState(name);
  return <input className="session-input-text" maxLength={TAB_NAME} value={typed} title={t("workshop.layout.tabName.hint")} aria-label={`${t("workshop.layout.tabName")}: ${name}`}
                onChange={e => setTyped(e.target.value)} onBlur={() => { if (!typed.trim()) setTyped(name); else if (typed.trim() !== name) rename(typed); }}
                onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
}

/** Without the choices taken back; nothing when none is left. */
function kept<T extends object>(look: T): T | undefined {
  const own = Object.entries(look).filter(([, v]) => v !== undefined);
  return own.length ? Object.fromEntries(own) as T : undefined;
}

/** What each section of the preview takes to be picked, dragged and resized. `shown`: the draft's place of each section drawn. */
function useFrame({ draft, change, shown, picked, pick, resize }: {
  draft: Draft; change: Props["change"]; shown: number[]; picked: string | null; pick: (key: string) => void; resize: (key: string, width: number) => void;
}): Frame {
  const t = useT();
  const dragged = useRef<number | null>(null);
  const [drop, setDrop] = useState<{ i: number; after: boolean } | null>(null);
  /** the half of a section the pointer is on: beside it when others stand there, else over or under it */
  const half = (e: DragEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), page = e.currentTarget.parentElement!.getBoundingClientRect();
    return box.width < page.width * 0.9 ? e.clientX > box.left + box.width / 2 : e.clientY > box.top + box.height / 2;
  };
  return i => {
    const place = shown[i], s = place === undefined ? undefined : draft.sections[place];
    if (place === undefined || !s) return {};
    const over = drop?.i === i && dragged.current !== null && dragged.current !== place;
    return {
      className: ["layout-section", s.key === picked ? "picked" : "", over ? (drop.after ? "drop-after" : "drop-before") : ""].filter(Boolean).join(" "),
      draggable: true,
      onClick: e => { e.stopPropagation(); pick(s.key); },
      onDragStart: e => { dragged.current = place; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", s.title); },
      onDragEnd: () => { dragged.current = null; setDrop(null); },
      onDragOver: e => {
        if (dragged.current === null) return;
        e.preventDefault();
        const after = half(e);
        if (drop?.i !== i || drop.after !== after) setDrop({ i, after });
      },
      onDrop: e => {
        const from = dragged.current;
        if (from === null) return;
        e.preventDefault();
        const before = place + (half(e) ? 1 : 0);
        change(d => ({ ...d, sections: movedBefore(d.sections, from, before) }));
        dragged.current = null;
        setDrop(null);
        pick(draft.sections[from]!.key);
      },
      inside: <Edge title={t("workshop.layout.edge")} resize={w => { pick(s.key); if (w !== lookOf(draft.look, s.look).width) resize(s.key, w); }} />,
    };
  };
}

/** A section's right edge: dragged, it says how many twelfths wide the section is. */
function Edge({ title, resize }: { title: string; resize: (width: number) => void }) {
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.parentElement!, page = box.parentElement!, gap = parseFloat(getComputedStyle(page).columnGap) || 0;
    const wide = page.getBoundingClientRect().width + gap;
    resize(Math.max(MIN_WIDTH, Math.min(FULL_WIDTH, Math.round(((e.clientX - box.getBoundingClientRect().left + gap) / wide) * FULL_WIDTH))));
  };
  return <span className="layout-edge" title={title} aria-hidden="true" onClick={e => e.stopPropagation()}
               onMouseDown={e => e.preventDefault()} onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={move} onPointerUp={move} />;
}

const WIDTHS: Record<number, string> = { 3: "1/4", 4: "1/3", 5: "5/12", 6: "1/2", 7: "7/12", 8: "2/3", 9: "3/4", 10: "5/6", 11: "11/12" };

/** The choices of the sheet's looks, or of a section's (`sheet`: what it takes where it says nothing). */
function Choices({ look, sheet, section = false, set }: {
  look: SectionLook & SheetLook; sheet?: SheetLook; section?: boolean; set: (f: (l: SectionLook & SheetLook) => SectionLook & SheetLook) => void;
}) {
  const t = useT();
  const now = lookOf(section ? sheet : look, section ? look : undefined);
  const put = (patch: SectionLook & SheetLook) => set(l => ({ ...l, ...patch }));
  const usual = t(section ? "workshop.layout.asSheet" : "workshop.layout.usual");
  const pick = <T extends string>(label: string, value: T | undefined, list: readonly T[], word: string, save: (v: T | undefined) => void) => (
    <label>{label}
      <select className="select-dropdown" value={value ?? ""} onChange={e => save(list.find(x => x === e.target.value))}>
        <option value="">{usual}</option>
        {list.map(x => <option key={x} value={x}>{t(`${word}.${x}`)}</option>)}
      </select>
    </label>
  );
  const border = look.border === undefined ? "" : look.border === false ? "off" : look.border === true ? "on" : "colour";
  return (
    <div className="layout-choices">
      <label>{t(section ? "workshop.layout.width" : "workshop.layout.widthAll")}
        <select className="select-dropdown" value={look.width ?? ""} onChange={e => put({ width: Number(e.target.value) || undefined })}>
          <option value="">{usual}</option>
          {Array.from({ length: FULL_WIDTH - MIN_WIDTH + 1 }, (_, i) => FULL_WIDTH - i).map(w => <option key={w} value={w}>{WIDTHS[w] ?? t("workshop.layout.full")}</option>)}
        </select>
      </label>
      {section && (
        <label title={t("workshop.layout.rows.hint")}>{t("workshop.layout.rows")}
          <select className="select-dropdown" value={look.rows ?? 1} onChange={e => put({ rows: Number(e.target.value) > 1 ? Number(e.target.value) : undefined })}>
            {Array.from({ length: MAX_ROWS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      )}
      {!section && <Colour label={t("workshop.layout.page")} value={look.page} usual={PLAIN.page} set={page => put({ page })} />}
      <Colour label={t(section ? "workshop.layout.background" : "workshop.layout.backgrounds")} value={look.background} usual={now.behind} set={background => put({ background })} />
      <Colour label={t("workshop.layout.text")} value={look.text} usual={now.text} set={text => put({ text })} />
      <Colour label={t("workshop.layout.title")} value={look.title} usual={now.title} set={title => put({ title })} />
      {now.faint && <p className="layout-faint" role="status">{t("workshop.layout.faint")}</p>}
      {pick<TextSize>(t("workshop.layout.size"), look.size, TEXT_SIZES, "workshop.layout.size", size => put({ size }))}
      {pick<Room>(t("workshop.layout.margin"), look.margin, ROOMS, "workshop.layout.room", margin => put({ margin }))}
      {!section && pick<Room>(t("workshop.layout.gap"), look.gap, ROOMS, "workshop.layout.room", gap => put({ gap }))}
      {pick(t("workshop.layout.border"), border || undefined, ["on", "off", "colour"] as const, "workshop.layout.border",
        v => put({ border: v === "on" ? true : v === "off" ? false : v === "colour" ? now.border ?? PLAIN.border : undefined }))}
      {typeof look.border === "string" && <Colour label={t("workshop.layout.borderColour")} value={look.border} usual={PLAIN.border} set={c => put({ border: c ?? true })} />}
    </div>
  );
}

/** A colour, or the usual one (×). */
function Colour({ label, value, usual, set }: { label: string; value?: string; usual: string; set: (c: string | undefined) => void }) {
  const t = useT();
  return (
    <div className="layout-colour">
      <label>{label} <input type="color" value={value ?? usual} onChange={e => set(e.target.value)} /></label>
      {value ? <button type="button" className="je-tool" title={t("workshop.layout.takeBack")} aria-label={`${t("workshop.layout.takeBack")}: ${label}`} onClick={() => set(undefined)}>×</button> : <span className="workshop-small">{t("workshop.layout.auto")}</span>}
    </div>
  );
}

/** Another of your sheets' looks put on this one. */
function CopyLook({ apply }: { apply: (s: JsonSheet) => void }) {
  const t = useT();
  const { data: files } = useLoad(myJsonFiles, []);
  const copy = useAction(async (id: number) => {
    const { sheet } = await readLibrarySheet(id);
    if (!hasLook(sheet)) throw new Error(t("workshop.layout.noLook"));
    apply(sheet);
  }, e => e.message);
  if (!files?.length) return null;
  return (
    <>
      <label title={t("workshop.layout.copy.hint")}>{t("workshop.layout.copy")}
        <select className="select-dropdown" value="" disabled={copy.busy} onChange={e => void copy.run(Number(e.target.value))}>
          <option value="">—</option>
          {files.map(a => <option key={a.asset_id} value={a.asset_id}>{nameOf(a)}</option>)}
        </select>
      </label>
      <InlineNotice notice={copy.notice} />
    </>
  );
}
