// ResourceEditor.tsx — owner / admin / master choose which resources every token can track (HP, Mana, Ammo…).
import { useEffect, useRef, useState } from "react";
import { LIMITS, type ResourceDraft } from "@criticaltable/shared";
import sheetIcon from "../../../../assets/changeTokenAndSheetIcon.png";
import noTargetIcon from "../../../../assets/noTargetIcon.png";
import pinIcon from "../../../../assets/pinIcon.png";
import targetIcon from "../../../../assets/targetIcon.png";
import { ActionButton } from "../../../ui/ActionButton";
import { FindBox, nameHas } from "../../../ui/FindBox";
import { IconButton } from "../../../ui/IconButton";
import { changeToken, saveResources } from "../../store/actions";
import { useLight, useTable } from "../../store/useTable";
import { table } from "../../store/tableStore";
import { fillTokens } from "../sheets/sheetValues";
import { t, tn } from "../../../i18n/i18n";

const PALETTE = ["#e53935", "#1e88e5", "#43a047", "#fdd835", "#8e24aa", "#fb8c00", "#00acc1", "#9e9e9e"];
/** `key`: to tell rows apart that have no id yet */
type Draft = ResourceDraft & { key: number };
let keys = 0;
/** a new resource starts pinned while fewer than this are */
const PINNED_START = 4;

/** Tokens on the map drop the max of resources that are single values now. */
async function dropMax() {
  const s = table.getState(), single = s.resources.filter(r => r.kind === "value").map(r => String(r.id));
  for (const tk of Object.values(s.tokens)) {
    const stale = single.filter(id => tk.res?.[id] && tk.res[id]!.m !== null);
    if (!stale.length) continue;
    const res = { ...tk.res };
    for (const id of stale) res[id] = { ...res[id]!, m: null };
    await changeToken(tk.id, { res }, true).catch(() => {});
  }
}

export function ResourceEditor() {
  const resources = useTable(s => s.resources), light = useLight();      // light: no rolls on targets, no sheets
  const [draft, setDraft] = useState<Draft[]>([]);
  const [dirty, setDirty] = useState(false);
  const [find, setFind] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const added = useRef(false);

  // what you're typing isn't overwritten by someone else's save
  useEffect(() => { if (!dirty) setDraft(resources.map(r => ({ ...r, key: ++keys }))); }, [resources, dirty]);
  useEffect(() => {
    if (added.current) list.current!.querySelector<HTMLInputElement>("li:last-child .res-name-input")?.focus();
    added.current = false;
  }, [draft.length]);

  const edit = (next: Draft[]) => { setDirty(true); setDraft(next); };
  const change = (d: Draft, patch: Partial<Draft>) => edit(draft.map(x => (x === d ? { ...x, ...patch } : x)));

  return (
    <>
      {draft.length > 5 && <FindBox value={find} onChange={setFind} />}
      <ul className="drawer-list res-editor" ref={list}>
        {draft.map((d, i) => (
          <li key={d.key} className="drawer-row" hidden={!!d.name && !nameHas(d.name, find)}>
            <div className="res-edit-top">
              <input type="color" className="res-color" aria-label={t("drawer.colorOf", { name: d.name || t("drawer.resource") })} value={d.color} onChange={e => change(d, { color: e.target.value })} />
              <input className="session-input-text res-name-input" maxLength={LIMITS.resourceName} placeholder={t("drawer.eGMana")} aria-label={t("drawer.resourceName")}
                     value={d.name} onChange={e => change(d, { name: e.target.value })} />
              <button type="button" className="grey-button" title={t("drawer.moveUp")} aria-label={t("drawer.moveUp")} disabled={i === 0}
                      onClick={() => edit([...draft.slice(0, i - 1), d, draft[i - 1]!, ...draft.slice(i + 1)])}>↑</button>
              <button type="button" className="red-button" title={t("common.remove")} aria-label={t("drawer.removeNamed", { name: d.name || t("drawer.resource") })}
                      onClick={() => edit(draft.filter(x => x !== d))}>×</button>
            </div>
            <div className="res-edit-bottom">
            <select className="select-dropdown res-kind" aria-label={t("drawer.howTracked", { name: d.name || t("drawer.thisResource") })} value={d.kind}
                    onChange={e => { const kind = e.target.value as Draft["kind"]; change(d, { kind, sheet: kind === "bar" }); }}>
              <option value="bar">{t("drawer.barNowMax")}</option><option value="value">{t("drawer.singleValue")}</option>
            </select>
            <IconButton className={d.pinned ? "icon-button res-pin on" : "icon-button res-pin"} icon={pinIcon}
                        title={t(d.pinned ? "drawer.pinned" : "drawer.notPinned", { name: d.name || t("drawer.thisResource") })}
                        aria-pressed={!!d.pinned} onClick={() => change(d, { pinned: !d.pinned })} />
            {!light && <IconButton className={d.target ? "icon-button res-target on" : "icon-button res-target"} icon={d.target ? targetIcon : noTargetIcon}
                        title={t(d.target ? "drawer.rollsChange" : "drawer.rollsDontChange", { name: d.name || t("drawer.thisResource") })}
                        aria-pressed={!!d.target} onClick={() => change(d, { target: !d.target })} />}
            {!light && <IconButton className={d.sheet ? "icon-button res-sheet on" : "icon-button res-sheet"} icon={sheetIcon}
                        title={t(d.sheet ? "drawer.toSheet" : "drawer.notToSheet", { name: d.name || t("drawer.thisResource") })}
                        aria-pressed={!!d.sheet} onClick={() => change(d, { sheet: !d.sheet })} />}
            </div>
          </li>
        ))}
      </ul>
      <div className="drawer-form">
        <button type="button" className="grey-button" disabled={draft.length >= LIMITS.resources} onClick={() => {
          added.current = true;
          setFind("");
          edit([...draft, { key: ++keys, name: "", color: PALETTE[draft.length % PALETTE.length]!, kind: "bar", sheet: !light, pinned: draft.filter(d => d.pinned).length < PINNED_START }]);
        }}>{t("drawer.addResource")}</button>
        <ActionButton className="gold-button" act={async () => {
          if (draft.some(d => !d.name.trim())) return { kind: "info", text: t("drawer.giveEveryResourceName") };
          await saveResources(draft.map(({ key: _, ...d }) => ({ ...d, name: d.name.trim() })));
          setDirty(false);
          await dropMax();                                       // a bar that became a single value has no max any more
          const n = await fillTokens();                          // what the sheets know about the new ones
          return { kind: "ok", text: n ? tn("drawer.savedTokensGot", n) : t("drawer.savedForEveryone"), ms: 5000 };
        }}>{t("drawer.saveEveryone")}</ActionButton>
      </div>
    </>
  );
}
