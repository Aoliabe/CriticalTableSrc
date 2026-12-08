// ColorRow.tsx — a few colors to pick with one click, and the browser's picker for any other.
import { t } from "../i18n/i18n";

type Props = { colors: readonly string[]; color: string; label: string; onPick: (color: string) => void };

export function ColorRow({ colors, color, label, onPick }: Props) {
  return (
    <div className="fog-row" role="group" aria-label={label}>
      {colors.map(c => <button key={c} type="button" className={c === color ? "tool-color on" : "tool-color"} style={{ background: c }} aria-label={c} aria-pressed={c === color} onClick={() => onPick(c)} />)}
      <input type="color" className="tool-color-own" title={t("adventure.anotherColor")} aria-label={t("adventure.anotherColor")} value={color} onChange={e => onPick(e.target.value)} />
    </div>
  );
}
