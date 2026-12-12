// Effects.tsx — what's on a token (blind, blessed…): each with how many turns it still lasts, and "+" to put on another.
import { useState, type FormEvent } from "react";
import { LIMITS, canAddEffects, canRemoveEffect, effectText, valueText, type Effect, type EffectValue, type TableEffect, type Token } from "@criticaltable/shared";
import deleteIcon from "../../../../assets/deleteIcon.png";
import { effectLook, picturedEffects } from "../../../shared/effectLook";
import { IconButton } from "../../../ui/IconButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { addEffect, removeEffect } from "../../store/actions";
import { useLight, useTable } from "../../store/useTable";
import { t as tr, tn } from "../../../i18n/i18n";

/** The names people here already use, and those that have a picture. */
export const knownEffects = (tokens: Token[]) =>
  [...new Set([...tokens.flatMap(t => t.effects ?? []).map(e => e.name.toLowerCase()), ...picturedEffects()])].sort();

export function Effects({ token: t }: { token: Token }) {
  const role = useTable(s => s.role), myKey = useTable(s => s.myKey), light = useLight();   // a light table has no effects
  const [adding, setAdding] = useState(false);
  const { run, notice } = useAction((e: Effect) => removeEffect(t.id, e.id), err => err.message);

  return (
    <div className="effects">
      {(t.effects ?? []).map(e => (
        <Chip key={e.id} effect={e} tied={e.from ? t.effects?.find(x => x.id === e.from)?.name : undefined} onRemove={canRemoveEffect(role, myKey, t, e) ? () => void run(e) : undefined} />
      ))}
      {canAddEffects(role) && !light && (
        <button type="button" className={adding ? "effect-add active" : "effect-add"} title={tr("adventure.addEffect")}
                aria-label={tr("adventure.addEffectTo", { name: t.name || tr("adventure.thisToken") })} aria-expanded={adding} onClick={() => setAdding(!adding)}>+</button>
      )}
      {adding && <NewEffect token={t} done={() => setAdding(false)} />}
      <InlineNotice notice={notice} />
    </div>
  );
}

/** `tied`: the effect that brought it, which it ends with. */
function Chip({ effect: e, tied, onRemove }: { effect: Effect; tied?: string; onRemove?: () => void }) {
  const look = effectLook(e.name);
  return (
    <span className={tied ? "effect-chip tied" : "effect-chip"} style={{ borderColor: look.color }} title={tied ? tr("adventure.tiedTo", { name: e.name, with: tied }) : e.until ? `${e.name}: ${lastsText(e.until)}` : e.turns === null ? e.name : tn("adventure.turnsMore", e.turns, { name: e.name })}>
      {look.icon && <img src={look.icon} alt="" />}
      {e.name}{e.turns !== null && <b>{e.turns}</b>}
      {onRemove && <button type="button" aria-label={tr("adventure.removeEffect", { effect: effectText(e) })} title={tr("common.remove")} onClick={onRemove}>×</button>}
    </span>
  );
}

const signed = (v: EffectValue) => valueText(v).replace(/^-/, "−");
/** One of the master's effects, as the drop-down shows it: its name, and what it changes. */
/** How long the master's effect lasts: "3 turns", "until the fight ends"… */
export const lastsText = (d: string) => (d === "fight" ? tr("effects.untilFight") : d === "scene" ? tr("effects.untilScene") : tr("effects.lasts", { n: d }));
export const effectOption = (e: TableEffect) => {
  const mods = [e.duration && lastsText(e.duration), ...e.mods.slice(0, 3).map(m => `${m.rollable} ${signed(m.value)}`)].filter(Boolean).join(", ");
  return mods ? `${e.name} (${mods}${e.mods.length > 3 ? ", …" : ""})` : e.name;
};

function NewEffect({ token: t, done }: { token: Token; done: () => void }) {
  const tokens = useTable(s => s.tokens), made = useTable(s => s.system.effects);
  const [name, setName] = useState(""), [turns, setTurns] = useState("");
  const { run, busy, notice } = useAction(async () => {
    if (!name.trim()) return { kind: "info", text: tr("adventure.nameFirst") };
    const lasts = turns.replace(/\s/g, "");
    await addEffect(t.id, name.trim(), lasts === "" ? null : /^\d+$/.test(lasts) ? Number(lasts) : lasts);
    done();
  }, err => err.message);
  const list = `effects-${t.id}`;

  return (
    <form className="effect-new" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(); }}>
      {made.length > 0 && (
        <select className="session-input-text effect-pick" aria-label={tr("adventure.mastersEffects")}
                value={made.find(e => e.name.toLowerCase() === name.trim().toLowerCase())?.name ?? ""}
                onChange={e => { setName(e.target.value); setTurns(made.find(x => x.name === e.target.value)?.duration ?? ""); }}>
          <option value="">{tr("adventure.mastersEffects")}</option>
          {made.map(e => <option key={e.name} value={e.name}>{effectOption(e)}</option>)}
        </select>
      )}
      <input className="session-input-text" list={list} autoFocus maxLength={LIMITS.effectName} placeholder={tr("adventure.effect")} aria-label={tr("adventure.effect")}
             value={name} onChange={e => setName(e.target.value)} />
      <datalist id={list}>{knownEffects(Object.values(tokens)).map(n => <option key={n} value={n} />)}</datalist>
      <input className="session-input-text effect-turns" maxLength={12} placeholder="∞" aria-label={tr("adventure.turnsEmptyUntilS")}
             title={tr("adventure.emptyUntilSRemoved")} value={turns} onChange={e => setTurns(e.target.value)} />
      <button className="gold-button btn-compact" disabled={busy}>{tr("adventure.add")}</button>
      <IconButton icon={deleteIcon} title={tr("adventure.donTAdd")} className="effect-cancel" onClick={done} />
      <InlineNotice notice={notice} />
    </form>
  );
}
