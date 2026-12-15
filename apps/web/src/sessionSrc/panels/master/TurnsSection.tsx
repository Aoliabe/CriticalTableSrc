// TurnsSection.tsx — System -> Actions -> Turn economy: how many moves, actions and reactions a token has each turn, and whether the
// table only counts them, warns in the chat when a token goes over, or stops players from going over. A move may also be measured:
// the token's resource picked here (Deslocamento, Speed) is how far one goes. A turn list (one of Actions -> Lists) puts its options
// in place of the built-in parts: each one's number is how many a turn has; what each is to the turn is set on the list.
import { MAX_TURN_PARTS, TURN_MODES, UNLIMITED, cleanSystem, type TurnEconomy } from "@criticaltable/shared";
import type { ReactNode } from "react";
import { SavedInput } from "../../../ui/SavedField";
import { useSystem } from "./systemSource";
import { Section } from "../drawer/Section";
import { t } from "../../../i18n/i18n";

export function TurnsSection() {
  const { system, resources, setSystem } = useSystem();
  const e = system.turns, lists = system.actions.lists;
  const list = e.list ? lists.find(l => l.name.toLowerCase() === e.list.toLowerCase()) : undefined;
  const set = (patch: Partial<TurnEconomy>) => setSystem(cleanSystem({ ...system, turns: { ...e, ...patch } }));
  const part = (key: "moves" | "actions" | "bonus" | "reactions", label: string, more?: ReactNode) => (
    <div className="turns-part">
      <label className="turns-count">
        <SavedInput type="number" className="session-input-text" min={UNLIMITED} max={MAX_TURN_PARTS} aria-label={label} title={t("gm.turnUnlimited")} value={String(e[key])} onSave={v => set({ [key]: Number(v) })} />
        <span>{label}</span>
      </label>
      {more && <div className="turns-more">{more}</div>}
    </div>
  );
  const check = (key: "movesAsActions" | "actionsAsMoves" | "splitMoves", label: string, hint?: string) => (
    <label className="gp-check" title={hint}><input type="checkbox" checked={e[key]} onChange={ev => set({ [key]: ev.target.checked })} /> {label}</label>
  );
  const speed = (
    <label className="turns-speed" title={t("gm.turnSpeed.hint")}>{t("gm.turnSpeed")}
      <select className="select-dropdown" aria-label={t("gm.turnSpeed")} value={e.speed} onChange={ev => set({ speed: ev.target.value })}>
        <option value="">{t("gm.turnSpeedNone")}</option>
        {!!e.speed && !resources.some(r => r.name === e.speed) && <option value={e.speed}>{e.speed}</option>}
        {resources.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
      </select>
    </label>
  );
  return (
    <Section id="system-turns" title={t("gm.turnEconomy")}>
      <div className="system-form">
        <div className="turns-modes" role="radiogroup" aria-label={t("gm.turnEconomy")}>
          {TURN_MODES.map(m => (
            <label key={m} className="gp-check" title={t(`gm.turnMode.${m}.hint`)}>
              <input type="radio" name="turnMode" checked={e.mode === m} onChange={() => set({ mode: m })} /> {t(`gm.turnMode.${m}`)}
            </label>
          ))}
        </div>
        <label className="system-row" title={t("gm.turnList.hint")}>{t("gm.turnList")}
          <select className="select-dropdown" aria-label={t("gm.turnList")} value={list?.name ?? ""} onChange={ev => set({ list: ev.target.value })}>
            <option value="">{t("gm.turnListNone")}</option>
            {lists.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
          </select>
        </label>
        {list ? (
          <fieldset className="turns-parts" disabled={e.mode === "off"}>
            <p className="drawer-hint">{t("gm.turnListParts")}</p>
            {check("splitMoves", t("gm.turnSplit"), t("gm.turnSplit.hint"))}
            {speed}
          </fieldset>
        ) : (
          <fieldset className="turns-parts" disabled={e.mode === "off"}>
            {part("moves", t("gm.turnMoves"), <>
              {check("movesAsActions", t("gm.turnToAction"))}
              {check("splitMoves", t("gm.turnSplit"), t("gm.turnSplit.hint"))}
              {speed}
            </>)}
            {part("actions", t("gm.turnActions"), check("actionsAsMoves", t("gm.turnToMove")))}
            {part("bonus", t("gm.turnBonus"))}
            {part("reactions", t("gm.turnReactions"))}
            <p className="drawer-hint">{t("gm.turnUnlimited")}</p>
          </fieldset>
        )}
      </div>
    </Section>
  );
}
