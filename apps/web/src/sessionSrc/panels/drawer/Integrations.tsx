// Integrations.tsx — programs beside the table: Beyond20 (D&D Beyond), on or off here, how to connect it, and which token stands
// for each character it told us about.
import { useEffect } from "react";
import { useStore } from "zustand";
import { canAddTokens } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { copyText } from "../../../ui/copyText";
import { t as tr } from "../../../i18n/i18n";
import { atTable, integrations, linkToken, myTokens, tokenOf, turnIntegration, type OutsideCharacter } from "../../store/integrations";
import { bringAll, tokenFrom } from "../../store/outsideToken";
import { useLight, useTable } from "../../store/useTable";

export function Integrations() {
  const { on, here, characters } = useStore(integrations), light = useLight(), address = `${location.origin}/*`;
  const known = Object.values(characters).sort((a, b) => a.name.localeCompare(b.name));
  useEffect(atTable, []);
  return (
    <div className="integration">
      <label className="drawer-option"><input type="checkbox" checked={on} onChange={e => turnIntegration(e.target.checked)} /> {tr("integrations.on")}</label>
      <p className={`integration-state${on && here ? " here" : ""}`} role="status">{tr(!on ? "integrations.off" : here ? "integrations.here" : "integrations.notHere")}</p>
      {on && <>
        {!here && (
          <ol className="integration-steps">
            <li>{tr("integrations.step1")}</li>
            <li>{tr("integrations.step2")}
              <span className="integration-address"><code>{address}</code><ActionButton className="grey-button btn-compact" act={() => copyText(address)}>{tr("gm.copy")}</ActionButton></span>
            </li>
            <li>{tr("integrations.stepApply")}</li>
            <li>{tr("integrations.step3")}</li>
          </ol>
        )}
        {!light && <p className="drawer-hint">{tr("integrations.targets")}</p>}
        {here && !known.length && <p className="drawer-hint">{tr("integrations.noCharacters")}</p>}
        {known.length > 0 && <>
          <h4 className="drawer-pane-title">{tr("sheets.characters")}</h4>
          <p className="drawer-hint">{tr("integrations.characters")}</p>
          <ul className="integration-characters">{known.map(c => <Stands key={c.key} character={c} />)}</ul>
        </>}
      </>}
    </div>
  );
}

/** Which token a character is: the one with its name, or the one picked. */
function Stands({ character: c }: { character: OutsideCharacter }) {
  const links = useStore(integrations, s => s.links), role = useTable(s => s.role);
  useTable(s => s.tokens);                                    // names and tokens change
  const mine = myTokens(), link = links[c.key], found = tokenOf(c, links), alone = tokenOf(c, {});
  const pick = async (value: string) => { linkToken(c.key, value === "auto" ? null : value === "none" ? "" : value); await bringAll(c.key); };
  return (
    <li>
      <span className="integration-name">{c.name}</span>
      <select className="select-dropdown" aria-label={tr("integrations.tokenOf", { name: c.name })} value={link === undefined ? "auto" : link === "" ? "none" : mine.some(t => t.id === link) ? link : "auto"}
              onChange={e => void pick(e.target.value)}>
        <option value="auto">{tr("gm.armorWay.auto")}: {alone?.name ?? tr("srv.noToken")}</option>
        {mine.map(t => <option key={t.id} value={t.id}>{t.name || tr("common.token")}</option>)}
        <option value="none">{tr("srv.noToken")}</option>
      </select>
      {!found && link !== "" && canAddTokens(role) && <button type="button" className="gold-button btn-compact" onClick={() => tokenFrom(c)}>{tr("integrations.addToken")}</button>}
    </li>
  );
}
