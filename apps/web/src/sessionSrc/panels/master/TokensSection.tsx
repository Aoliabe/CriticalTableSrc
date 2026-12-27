// TokensSection.tsx — System -> Tokens: what the game says of its tokens. Their sizes come from one of the system's lists
// (System -> Lists; shared sizes.ts), or are the standard squares. And where its monsters come from: the link of its bestiary.
import { useEffect, useState } from "react";
import { cleanActionRules, cleanFileLink, cleanSystem, sizeList } from "@criticaltable/shared";
import { useSystem } from "./systemSource";
import { Section } from "../drawer/Section";
import { t } from "../../../i18n/i18n";

export function TokensSection() {
  const { system, setSystem } = useSystem();
  const a = system.actions;
  return (
    <Section id="system-tokens" title={t("gm.tokens")}>
      <div className="system-form">
        <label className="system-row">{t("gm.sizeList")}
          <select className="select-dropdown" value={sizeList(a)?.name ?? ""}
                  onChange={e => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, sizes: e.target.value }) }))}>
            <option value="">{t("gm.sizeListNone")}</option>
            {a.lists.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
          </select>
        </label>
        <p className="drawer-hint">{t("gm.sizeList.hint")}</p>
        <BestiaryLink link={system.bestiary ?? ""} set={bestiary => setSystem(cleanSystem({ ...system, bestiary }))} />
      </div>
    </Section>
  );
}

/** Kept on leaving the field; one that isn't a link stays there, said so. */
function BestiaryLink({ link, set }: { link: string; set: (link: string) => void }) {
  const [text, setText] = useState(link);
  useEffect(() => setText(link), [link]);
  const bad = !!text.trim() && !cleanFileLink(text);
  return (
    <>
      <label>{t("gm.bestiaryLink")}
        <input className="session-input-text" value={text} placeholder="https://" aria-invalid={bad} onChange={e => setText(e.target.value)}
               onBlur={() => { if (!bad && cleanFileLink(text) !== link) set(cleanFileLink(text)); }} />
      </label>
      <p className={bad ? "drawer-hint error-msg" : "drawer-hint"}>{t(bad ? "bestiaryShop.notLink" : "gm.bestiaryLink.hint")}</p>
    </>
  );
}
