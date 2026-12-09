// DicePanel.tsx — a roll without typing: how many dice, which die, keep the highest or lowest, a modifier, a label.
// It sends the same "/r" the chat does. The button sits under the chat button.
import { useState } from "react";
import { seesHidden } from "@criticaltable/shared";
import rollsIcon from "../../../../assets/rollsIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { say } from "../../store/actions";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";
import { setDicePrefs, useDicePrefs } from "../../dice3d/prefs";
import { diceSkin } from "@criticaltable/shared";
import { useMySkins } from "../../dice3d/skins";

const DICE = [4, 6, 8, 10, 12, 20, 100];
type Keep = "" | "kh" | "kl";
const whole = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.trunc(Number(v) || 0)));

/** The "/r" expression the panel builds. */
export function diceExpression(count: number, sides: number, keep: Keep, kept: number, mod: number) {
  const k = keep && kept < count ? `${keep}${kept}` : "";
  return `${count}d${sides}${k}${mod > 0 ? `+${mod}` : mod < 0 ? mod : ""}`;
}

export function DicePanel() {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState("1"), [sides, setSides] = useState(20), [keep, setKeep] = useState<Keep>(""), [kept, setKept] = useState("1");
  const [mod, setMod] = useState("0"), [label, setLabel] = useState(""), [secret, setSecret] = useState(false), [error, setError] = useState("");
  const runs = useTable(s => seesHidden(s.role));
  const prefs = useDicePrefs();
  const skin = diceSkin(useMySkins()?.chosen), skinned = prefs.useSkin && !!skin;
  const n = whole(count, 1, 100), expr = diceExpression(n, sides, keep, whole(kept, 1, n), whole(mod, -999, 999));
  const roll = () => {
    setError("");
    say(`/r ${expr} ${label.trim()}`.trim(), runs && secret, prefs.roll ? { color: prefs.color, ...(skinned ? { skin: true } : {}) } : undefined).catch((e: Error) => setError(e.message));
  };
  return (
    <>
      <IconButton className={open ? "dice-open-button active" : "dice-open-button"} icon={rollsIcon} data-tour="dice-panel" title={t("dice.panel")} aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="dice-panel" role="dialog" aria-label={t("dice.panel")} onKeyDown={e => { if (e.key === "Escape") setOpen(false); if (e.key === "Enter") roll(); }}>
          <div className="dice-row">
            <input type="number" min={1} max={100} value={count} aria-label={t("dice.count")} title={t("dice.count")} onChange={e => setCount(e.target.value)} />
            <div className="dice-faces">
              {DICE.map(d => <button key={d} type="button" className="grey-button" aria-pressed={d === sides} onClick={() => setSides(d)}>d{d}</button>)}
            </div>
          </div>
          <div className="dice-row">
            <select value={keep} aria-label={t("dice.keep")} onChange={e => setKeep(e.target.value as Keep)}>
              <option value="">{t("dice.keepAll")}</option>
              <option value="kh">{t("dice.keepHighest")}</option>
              <option value="kl">{t("dice.keepLowest")}</option>
            </select>
            {keep && <input type="number" min={1} max={n} value={kept} aria-label={t("dice.kept")} onChange={e => setKept(e.target.value)} />}
          </div>
          <div className="dice-row">
            <label>{t("dice.modifier")} <input type="number" value={mod} onChange={e => setMod(e.target.value)} /></label>
            <input type="text" maxLength={100} placeholder={t("dice.label")} value={label} onChange={e => setLabel(e.target.value)} />
          </div>
          <div className="dice-row">
            <label className="dice-3d" title={t("dice.threeDHint")}><input type="checkbox" checked={prefs.roll} onChange={e => setDicePrefs({ roll: e.target.checked })} /> {t("dice.threeD")}</label>
            {prefs.roll && <>
              <input type="radio" name="diceLook" checked={!skinned} aria-label={t("dice.color")} onChange={() => setDicePrefs({ useSkin: false })} />
              <input type="color" value={prefs.color} aria-label={t("dice.color")} title={t("dice.color")} onChange={e => setDicePrefs({ color: e.target.value, useSkin: false })} />
              <label className="dice-3d" title={skin ? skin.name : t("dice.skinHint")}>
                <input type="radio" name="diceLook" disabled={!skin} checked={skinned} onChange={() => setDicePrefs({ useSkin: true })} /> {t("dice.skin")}
              </label>
            </>}
          </div>
          <div className="dice-row">
            <code className="dice-expr">{expr}</code>
            {runs && <label className="dice-secret"><input type="checkbox" checked={secret} onChange={e => setSecret(e.target.checked)} /> {t("dice.secret")}</label>}
            <button type="button" className="gold-button" onClick={roll}>{t("dice.roll")}</button>
          </div>
          {error && <p className="dice-error">{error}</p>}
        </div>
      )}
    </>
  );
}
