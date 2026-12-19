// SheetNames.tsx — a list of roll names the rules name (attack rolls, damage adds, saves): each with ×. Added by typing (with
// the rolls on the sheets the source knows as suggestions), picked from the sheets, or taken from one of the system's lists
// (all its options at once). A system can be made before any sheet: a name no sheet has yet is kept, marked.
import { useState } from "react";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

const same = (a: string, b: string) => a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();
const MAX_NAMES = 40;

export function SheetNames({ title, value, onChange }: { title: string; value: string[]; onChange: (next: string[]) => void }) {
  const [found, setFound] = useState<{ rolls: string[]; numbers: string[] } | null>(null), [looking, setLooking] = useState(false), [typed, setTyped] = useState("");
  const { rollables: rollablesOnTable, numbers: numbersOnTable, system } = useSystem();
  const look = async () => {
    if (found || looking) return;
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
  const add = (names: string[]) => {
    const next = [...value];
    for (const n of names.map(x => x.replace(/\s+/g, " ").trim()).filter(Boolean)) if (!next.some(v => same(v, n)) && next.length < MAX_NAMES) next.push(n);
    if (next.length !== value.length) onChange(next);
  };
  const unused = (a: string[]) => a.filter(n => !value.some(v => same(v, n)));
  const rolls = unused(found?.rolls ?? []), numbers = unused(found?.numbers ?? []);
  const onSheets = (n: string) => !found || !found.rolls.length || [...found.rolls, ...found.numbers].some(x => same(x, n));
  const lists = system.actions.lists.filter(l => l.options.length), listId = `sheet-names-${title.replace(/\W+/g, "-")}`;
  const take = () => { add([typed]); setTyped(""); };
  return (
    <div className="target-rules" role="list" aria-label={title}>
      <strong>{title}</strong>
      {value.length > 0 && (
        <div className="target-rule">
          {value.map(n => (
            <button key={n} type="button" className={onSheets(n) ? "target-chip" : "target-chip sheet-name-missing"} role="listitem"
                    title={onSheets(n) ? t("common.remove") : t("gm.notOnSheets")} onClick={() => onChange(value.filter(v => v !== n))}>{n}{onSheets(n) ? "" : " ⚠"} ×</button>
          ))}
        </div>
      )}
      <div className="target-rule sheet-pick">
        <input className="session-input-text" list={listId} placeholder={t("gm.typeName")} aria-label={`${title}: ${t("gm.typeName")}`} value={typed}
               onFocus={() => void look()} onChange={e => setTyped(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); take(); } }} />
        <datalist id={listId}>
          {[...rolls, ...numbers].map(n => <option key={n} value={n} />)}
        </datalist>
        <button type="button" className="grey-button btn-compact" disabled={!typed.trim()} onClick={take}>+</button>
        {lists.length > 0 && (
          <select className="select-dropdown" aria-label={t("gm.fromList")} value="" onChange={e => { const l = lists.find(x => x.name === e.target.value); if (l) add(l.options.map(o => o.name)); }}>
            <option value="">{t("gm.fromList")}</option>
            {lists.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
          </select>
        )}
        {looking && <small>{t("gm.lookingAtSheets")}</small>}
      </div>
    </div>
  );
}
