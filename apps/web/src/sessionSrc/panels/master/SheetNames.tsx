// SheetNames.tsx — a list of roll names the master picks from the sheets on the table (attack rolls, damage adds, saves):
// each with ×, and "+ Add" that lists the rolls found on the sheets behind the table's tokens, exactly as they're written there.
import { useState } from "react";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";


const same = (a: string, b: string) => a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();

export function SheetNames({ title, value, onChange }: { title: string; value: string[]; onChange: (next: string[]) => void }) {
  const [found, setFound] = useState<{ rolls: string[]; numbers: string[] } | null>(null), 
  [looking, setLooking] = useState(false), { rollables: rollablesOnTable, numbers: numbersOnTable } = useSystem();
  const open = async () => {
    setLooking(true);
    const [rolls, numbers] = await Promise.all([
      rollablesOnTable(r => r.filter(x => x.roll && x.kind !== "damage").map(x => x.label.trim())).catch(() => []),
      numbersOnTable().catch(() => []),
    ]);
    const tidy = (a: string[]) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y));
        const r = tidy(rolls);
    setFound({ rolls: r, numbers: tidy(numbers).filter(n => !r.some(x => same(x, n))) });
    setLooking(false);
  };
  const unused = (a: string[]) => a.filter(n => !value.some(v => same(v, n)));
  const rolls = unused(found?.rolls ?? []), numbers = unused(found?.numbers ?? []);
  return (
    <div className="target-rules" role="list" aria-label={title}>
      <strong>{title}</strong>
      {value.length > 0 && (
        <div className="target-rule">
          {value.map(n => (
            <button key={n} type="button" className="target-chip" role="listitem" title={t("common.remove")} onClick={() => onChange(value.filter(v => v !== n))}>{n} ×</button>
          ))}
        </div>
      )}
      {found === null ? (
        <button type="button" className="grey-button" disabled={looking} onClick={() => void open()}>{looking ? t("gm.lookingAtSheets") : `+ ${t("gm.addFromSheets")}`}</button>
      ) : (
        <div className="target-rule sheet-pick">
          <select className="select-dropdown" aria-label={t("gm.addFromSheets")} value="" onChange={e => { if (e.target.value) onChange([...value, e.target.value]); setFound(null); }}>
            <option value="">{rolls.length || numbers.length ? t("gm.pickSheetRoll") : t("gm.noSheetRolls")}</option>
            {rolls.map(n => <option key={n} value={n}>{n}</option>)}
            {numbers.length > 0 && (
              <optgroup label={t("gm.sheetNumbers")}>
                {numbers.map(n => <option key={`n:${n}`} value={n}>{n}</option>)}
              </optgroup>
            )}
          </select>
          <button type="button" className="grey-button" aria-label={t("common.cancel")} onClick={() => setFound(null)}>×</button>
        </div>
      )}
    </div>
  );
};
