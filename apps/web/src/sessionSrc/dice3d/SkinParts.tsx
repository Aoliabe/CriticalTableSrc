// SkinParts.tsx — a dice skin's name and card (Profile → Account, Admin), and the pick of one's own skins in the table (Adventure → Tools).
import { useState, type ReactNode } from "react";
import type { DiceSkin as Skin } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { InlineNotice } from "../../ui/InlineNotice";
import { chooseSkin, nameStyle, nameUrl, skinUrl, useMySkins } from "./skins";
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

/** One's own skins, one column, to pick the one thrown with (claiming new ones stays in the profile). Nothing if none owned. */
export function SkinPicker() {
  const t = useT();
  const mine = useMySkins();
  const [error, setError] = useState("");
  if (!mine || mine.owned.length === 0) return null;
  const tried = (p: Promise<unknown>) => { setError(""); p.catch((e: Error) => setError(e.message)); };
  return (
    <>
      <h4 className="drawer-pane-title">{t("account.diceSkin")}</h4>
      <div className="dice-skin-cards one-column" role="radiogroup" aria-label={t("account.diceSkinPick")}>
        <NoneCard label={t("account.diceSkinNone")}>
          <input type="radio" name="tableDiceSkin" checked={!mine.chosen} onChange={() => tried(chooseSkin(null))} />
        </NoneCard>
        {mine.owned.map(s => (
          <label key={s.id}>
            <SkinCard skin={s}><input type="radio" name="tableDiceSkin" checked={mine.chosen === s.id} onChange={() => tried(chooseSkin(s.id))} /></SkinCard>
          </label>
        ))}
      </div>
      <InlineNotice notice={error ? { kind: "err", text: error } : null} />
    </>
  );
}
