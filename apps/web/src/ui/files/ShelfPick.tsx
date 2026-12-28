// ShelfPick.tsx — a button that opens a workshop's shelf (what people made public there), found by name: one is used as it is,
// nothing is cloned.
import { useState } from "react";
import { useT } from "../../i18n/i18n";
import { useShelf } from "../../profileSrc/assets/AssetFilter";
import { nameOf, type JsonKind, type LibItem } from "../../shared/library";
import { ActionButton } from "../ActionButton";
import { FindBox } from "../FindBox";
import { Pagination } from "../Pagination";
import type { Notice } from "../useAction";

type Props = {
  kind: JsonKind;
  /** the button's words, and what an empty shelf says */
  label: string; empty: string;
  /** Throws what to tell people when it didn't work. */
  pick: (a: LibItem) => Promise<Notice | void>;
};

export function ShelfPick({ label, ...shelf }: Props) {
  const [open, setOpen] = useState(false);
  return (<>
    <button type="button" className="grey-button" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
    {open && <Rows {...shelf} />}
  </>);
}

function Rows({ kind, empty, pick }: Omit<Props, "label">) {
  const t = useT();
  const shelf = useShelf("public", kind), { rows, error, page, totalPages, setPage } = shelf.list;
  return (
    <div className="shelf-pick">
      <FindBox value={shelf.name} onChange={shelf.setName} />
      {rows?.length ? (
        <ul className="drawer-list">
          {rows.map(a => (
            <li key={a.asset_id} className="drawer-row">
              <span>{nameOf(a).replace(/\.json$/i, "")} · {a.mine ? t("assets.you") : a.display_name}</span>
              <ActionButton className="grey-button btn-compact" act={() => pick(a)}>{t("systemShop.use")}</ActionButton>
            </li>
          ))}
        </ul>
      ) : <small className="drawer-hint">{error ? t("list.failed", { error: error.message }) : !rows ? t("common.loading") : shelf.asked ? t("assets.noMatch") : empty}</small>}
      <Pagination id={`shelf-${kind}-pager`} page={page} totalPages={totalPages} onPage={setPage} />
    </div>
  );
}
