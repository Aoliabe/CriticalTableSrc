// TokensSection.tsx — System -> Tokens: what the game says of its tokens. Their sizes come from one of the system's lists
// (System -> Lists; shared sizes.ts), or are the standard squares.
import { cleanActionRules, cleanSystem, sizeList } from "@criticaltable/shared";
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
      </div>
    </Section>
  );
}
