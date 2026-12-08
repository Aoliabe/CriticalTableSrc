// ItemList.tsx — a list of rows in pages, with its heading.
import type { Key, ReactNode } from "react";
import { useT } from "../i18n/i18n";
import { Pagination } from "./Pagination";
import type { List } from "./useLoad";

type Props<T> = {
  id: string;
  title?: string;
  list: List<T>;
  pagerId: string;
  /** Shown instead of rows; without it, an empty list isn't shown at all. */
  empty?: string;
  keyOf: (item: T) => Key;
  children: (item: T) => ReactNode;
};

export function ItemList<T>({ id, title, list, pagerId, empty, keyOf, children }: Props<T>) {
  const t = useT();
  const { rows, error } = list;
  if (!rows && !error) return null;                       // still loading
  if (!rows?.length && !empty && !error) return null;
  return (
    <>
      {title && <h2>{title}</h2>}
      <ul id={id} className="profile-list">
        {rows?.map(item => <li key={keyOf(item)} data-id={keyOf(item)}>{children(item)}</li>)}
        {!rows?.length && <li className="empty-msg">{error ? t("list.failed", { error: error.message }) : empty}</li>}
      </ul>
      <Pagination id={pagerId} page={list.page} totalPages={list.totalPages} onPage={list.setPage} />
    </>
  );
}
