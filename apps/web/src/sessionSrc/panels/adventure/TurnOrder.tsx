// TurnOrder.tsx — who's next: the list (drag to reorder), and those who can still roll their way in.
import { useEffect, useState } from "react";
import { LIMITS, canRunFight, mainDice, type Fighter, type Token } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { useReorder } from "../../../ui/useReorder";
import { endFight, moveFighter, removeFighter, rollInitiative, setInitiative } from "../../store/actions";
import { mayEdit, openCard, pointAt } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { HideButton } from "../tokens/HideButton";
import { TokenPortrait } from "../tokens/TokenPortrait";
import { Effects } from "./Effects";
import { TurnButtons } from "./TurnButtons";
import { sheetInitiative } from "../sheets/sheetValues";
import { t as tr } from "../../../i18n/i18n";

export function TurnOrder() {
  const fight = useTable(s => s.fight), tokens = useTable(s => s.tokens), role = useTable(s => s.role);
  const runs = canRunFight(role);
  const order = fight.order.filter(f => tokens[f.id]);
  const out = Object.values(tokens).filter(t => mayEdit(t) && !fight.order.some(f => f.id === t.id));
  const { run, notice } = useAction((id: string, before: string | null) => moveFighter(id, before), err => err.message);

  const reorder = useReorder("application/x-ct-turn", order.map(f => f.id), (id, before) => void run(id, before));

  return (
    <div className="turn-order">
      {order.length > 0 && (
        <>
          <div className="turn-head">
            {fight.round > 0 && <span className="turn-round" title={tr("adventure.round", { round: fight.round })}>{fight.round}</span>}
            <TurnButtons />
            {runs && <ActionButton className="red-button btn-compact turn-end-all" confirm={{ question: tr("adventure.endTimedEffectsEnd"), yes: tr("adventure.end") }} act={endFight}>{tr("adventure.end")}</ActionButton>}
          </div>
          <ol className={reorder.last ? "turn-list reorder drop-last" : "turn-list reorder"} {...reorder.list}>
            {order.map((f, i) => {
              const t = tokens[f.id]!;
              return (
                <li key={f.id} {...(runs ? reorder.row(f.id, i) : {})} aria-current={fight.turn === f.id || undefined}
                    className={["turn-row", fight.turn === f.id && "now", t.hidden && "unseen", runs && "grabs", reorder.isHere(f.id) && "drop-here"].filter(Boolean).join(" ")}
                    onMouseEnter={() => pointAt(f.id)} onMouseLeave={() => pointAt(null)}>
                  {runs && reorder.grip(f.id, i, t.name || tr("common.token"))}
                  <InitField fighter={f} token={t} />
                  <button type="button" className="turn-face" title={t.name || tr("common.token")} aria-label={tr("gm.open2", { name: t.name || tr("common.token") })} onClick={() => openCard(t.id)}><TokenPortrait token={t} /></button>
                  <div className="turn-what"><strong>{t.name || tr("common.token")}</strong><Effects token={t} /></div>
                  <HideButton token={t} eye />
                  {runs && <ActionButton className="turn-out" title={tr("adventure.takeOutOrder")} aria-label={tr("adventure.takeOutOf", { name: t.name || tr("common.token") })} act={() => removeFighter(f.id)}>×</ActionButton>}
                </li>
              );
            })}
          </ol>
          <InlineNotice notice={notice} />
        </>
      )}
      {out.length > 0 && <ul className="turn-list turn-others">{out.map(t => <Roller key={t.id} token={t} />)}</ul>}
      {!order.length && !out.length && <p className="drawer-hint">{tr("adventure.nobodyHereYet")}</p>}
    </div>
  );
}

function InitField({ fighter: f, token: t }: { fighter: Fighter; token: Token }) {
  const { run, notice } = useAction((v: string) => setInitiative(f.id, v.trim() === "" ? null : Number(v)), err => err.message);
  if (!mayEdit(t)) return <span className="turn-init">{f.init ?? "–"}</span>;
  return (
    <>
      <SavedInput className="session-input-text turn-init" type="number" max={LIMITS.initiative} aria-label={tr("adventure.initiativeOf", { name: t.name || tr("common.token") })}
                  value={f.init === null ? "" : String(f.init)} onSave={v => void run(v)} />
      <InlineNotice notice={notice} />
    </>
  );
}

/** "+8" instead of "1d20+8", what people usually write. */
const short = (main: string, roll = "") => (roll.startsWith(main) && /^([+-]|$)/.test(roll.slice(main.length)) ? roll.slice(main.length) : roll);

function Roller({ token: t }: { token: Token }) {
  const [typed, setTyped] = useState<string | null>(null);
  const main = useTable(s => mainDice(s.system.rolls)), onSheet = useTable(s => s.sheetInit[t.id]);
  const roll = typed ?? short(main, onSheet ?? t.initRoll);
  useEffect(() => {                                       // a token from a character sheet: its initiative, without opening the sheet
    if (t.character && !onSheet) sheetInitiative(t.id).catch(err => console.warn("The sheet's initiative:", err));
  }, [t.id, t.character, onSheet]);
  const { run, busy, notice } = useAction(() => rollInitiative(t.id, roll), err => err.message);
  return (
    <li className={t.hidden ? "turn-row unseen" : "turn-row"} onMouseEnter={() => pointAt(t.id)} onMouseLeave={() => pointAt(null)}>
      <button type="button" className="turn-face" title={t.name || tr("common.token")} aria-label={tr("gm.open2", { name: t.name || tr("common.token") })} onClick={() => openCard(t.id)}><TokenPortrait token={t} /></button>
      <div className="turn-what"><strong>{t.name || tr("common.token")}</strong></div>
      <input className="session-input-text turn-roll" maxLength={LIMITS.initiativeRoll} placeholder="+0" aria-label={tr("adventure.initiativeModifierOf", { name: t.name || tr("common.token") })}
             title={tr("adventure.modifierWholeRoll2d6")} value={roll} onChange={e => setTyped(e.target.value)}
             onKeyDown={e => { if (e.key === "Enter") void run(); }} />
      <button type="button" className="gold-button btn-compact" aria-label={tr("adventure.rollInitiativeFor", { name: t.name || tr("common.token") })} disabled={busy} onClick={() => void run()}>{tr("adventure.roll")}</button>
      <InlineNotice notice={notice} />
    </li>
  );
}
