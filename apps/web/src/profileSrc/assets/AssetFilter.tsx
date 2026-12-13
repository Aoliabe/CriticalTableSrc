// AssetFilter.tsx — the bar on top of each library list (yours, friends', public): find by name, and the order.
import { useEffect, useState } from "react";
import { useT } from "../../i18n/i18n";
import { LIB_ORDERS, libOrder, libraryPage, type JsonKind, type LibItem, type LibOrder, type Shelf } from "../../shared/library";
import { FindBox } from "../../ui/FindBox";
import { useList, type ListPage } from "../../ui/useLoad";

/** One shelf of the library, searched by name and ordered; a new search or order starts again from the first page. `kind`: see libraryPage. */
export function useShelf(which: Shelf, kind?: JsonKind) {
  const [name, setName] = useState("");
  const [asked, setAsked] = useState("");                  // what the list was last loaded with
  const [order, setOrder] = useState<LibOrder>(libOrder("date"));
  useEffect(() => {
    const t = setTimeout(() => setAsked(name.trim()), 300);
    return () => clearTimeout(t);
  }, [name]);
  const list = useList(async (page): Promise<ListPage<LibItem>> => {
    const d = await libraryPage(which, page, 10, asked, order, kind);
    return { rows: d.assets, totalPages: d.totalPages };
  }, [asked, order]);
  const { setPage } = list;
  useEffect(() => setPage(1), [asked, order, setPage]);
  return { list, name, setName, asked, order, setOrder };
}
export type ShelfState = ReturnType<typeof useShelf>;

export function AssetFilter({ shelf }: { shelf: ShelfState }) {
  const t = useT();
  const { order, setOrder } = shelf;
  return (
    <div className="asset-filter">
      <FindBox value={shelf.name} onChange={shelf.setName} />
      <select className="select-dropdown" aria-label={t("assets.orderBy")} title={t("assets.orderBy")} value={order.by}
              onChange={e => setOrder(libOrder(e.target.value as LibOrder["by"]))}>
        {LIB_ORDERS.map(by => <option key={by} value={by}>{t(`assets.order.${by}`)}</option>)}
      </select>
      <button type="button" className="grey-button" aria-label={t("assets.reverse")} title={t("assets.reverse")}
              onClick={() => setOrder({ ...order, desc: !order.desc })}>{order.desc ? "↓" : "↑"}</button>
    </div>
  );
}
