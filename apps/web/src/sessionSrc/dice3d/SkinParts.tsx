// SkinParts.tsx — a dice skin's name and card (Profile → Account, Admin), and the table's Settings → Dice tab (3D on/off, my look).
import { useState, type ReactNode } from "react";
import type { DiceSkin as Skin } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { InlineNotice } from "../../ui/InlineNotice";
import { chooseSkin, nameStyle, nameUrl, skinUrl, useMySkins } from "./skins";
import { setDicePrefs, useDicePrefs } from "./prefs";
import noneIcon from "../../../assets/noneIcon.png";

/** A skin's name: its picture if it has one, else the text in its gradient. */
export function SkinName({ skin }: { skin: Skin }) {
  const url = skin.nameFile ? nameUrl(skin.nameFile) : "";
  return url ? <img className="dice-skin-name" src={url} alt={skin.name} /> : <b style={nameStyle(skin)}>{skin.name}</b>;
}

export function SkinCard({ skin, children, note }: { skin: Skin; children?: ReactNode; note?: string }) {
  return (
    <div className="dice-skin-card">
      {children}
      <img src={skinUrl(skin.file)} alt="" />
      <span><SkinName skin={skin} />{note && <small>{note}</small>}</span>
    </div>
  );
}

/** "None" (plain dice), a card like the skins', with the none icon in place of a picture. */
export function NoneCard({ children, label }: { children: ReactNode; label: string }) {
  return (
    <label>
      <div className="dice-skin-card">{children}<img src={noneIcon} alt="" /><span><b>{label}</b></span></div>
    </label>
  );
}

/** Settings → Dice: whether 3D dice are thrown on my screen, and my own dice's look (a color, or one of my skins; claiming new
 *  ones stays in the profile). Others' rolls come in their own looks. */
export function DiceLook() {
  const t = useT();
  const prefs = useDicePrefs();
  const mine = useMySkins();
  const [error, setError] = useState("");
  const pick = (id: string) => { setError(""); setDicePrefs({ useSkin: true }); chooseSkin(id).catch((e: Error) => setError(e.message)); };
  const plain = !prefs.useSkin || !mine?.owned.some(s => s.id === mine.chosen);
  return (
    <>
      <label className="drawer-option" title={t("drawer.see3dHint")}>
        <input type="checkbox" checked={prefs.see} onChange={e => setDicePrefs({ see: e.target.checked })} /> {t("drawer.see3d")}
      </label>
      <h4 className="drawer-pane-title">{t("account.diceSkin")}</h4>
      <div className="dice-skin-cards one-column" role="radiogroup" aria-label={t("account.diceSkinPick")}>
        <NoneCard label={t("dice.plain")}>
          <input type="radio" name="tableDiceSkin" checked={plain} onChange={() => setDicePrefs({ useSkin: false })} />
          <input type="color" value={prefs.color} aria-label={t("dice.color")} title={t("dice.color")}
                 onChange={e => setDicePrefs({ color: e.target.value, useSkin: false })} />
        </NoneCard>
        {mine?.owned.map(s => (
          <label key={s.id}>
            <SkinCard skin={s}><input type="radio" name="tableDiceSkin" checked={!plain && mine.chosen === s.id} onChange={() => pick(s.id)} /></SkinCard>
          </label>
        ))}
      </div>
      {mine && mine.owned.length === 0 && <p className="hint">{t("dice.skinHint")}</p>}
      <InlineNotice notice={error ? { kind: "err", text: error } : null} />
    </>
  );
}
