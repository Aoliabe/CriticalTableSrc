// SheetWarnings.tsx — what a sheet's file says that the app doesn't read (shared/sheet/warnings.ts), for who opens the file.
import { useT } from "../../i18n/i18n";
import { MAX_WARNINGS, type SheetWarning } from "../../shared/sheet/warnings";

export function SheetWarnings({ of: list, close }: { of: SheetWarning[]; close?: () => void }) {
  const t = useT();
  if (!list.length) return null;
  return (
    <details className="sheet-warnings">
      <summary>⚠ {t("sheetWarn.count", { n: list.length >= MAX_WARNINGS ? `${MAX_WARNINGS}+` : list.length })}
        {close && <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("common.close")} onClick={e => { e.preventDefault(); close(); }}>×</button>}</summary>
      <ul>
        {list.map((w, i) => (
          <li key={i}>{w.at && <b>{w.at}: </b>}{t(`sheetWarn.${w.why}`, { field: w.field })}{w.meant && ` ${t("sheetWarn.meant", { field: w.meant })}`}</li>
        ))}
      </ul>
    </details>
  );
}
