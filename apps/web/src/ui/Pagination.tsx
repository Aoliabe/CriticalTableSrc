import { useT } from "../i18n/i18n";

type Props = { id: string; page: number; totalPages: number; onPage: (page: number) => void };

/** Previous / Next, only when there's more than one page. */
export function Pagination({ id, page, totalPages, onPage }: Props) {
  const t = useT();
  if (totalPages <= 1) return null;
  return (
    <div id={id} className="pagination">
      <button type="button" className="grey-button" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t("list.previous")}</button>
      {" "}<span>{t("list.page", { page, total: totalPages })}</span>{" "}
      <button type="button" className="grey-button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>{t("list.next")}</button>
    </div>
  );
}
