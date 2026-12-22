// Effects.tsx — what's on a token (blind, blessed…): each with how many turns it still lasts, and "+" to put on another.
import { useState, type FormEvent } from "react";
import { LIMITS, canAddEffects, canRemoveEffect, countOf, effectText, textsText, valueText, type Effect, type EffectValue, type TableEffect, type Token } from "@criticaltable/shared";
import deleteIcon from "../../../../assets/deleteIcon.png";
import { effectLook, effectSymbol, picturedEffects } from "../../../shared/effectLook";
import { lastsText } from "../../../shared/effectText";
import { IconButton } from "../../../ui/IconButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { addEffect, countEffect, removeEffect } from "../../store/actions";
import { useLight, useTable } from "../../store/useTable";
import { t as tr, tn } from "../../../i18n/i18n";

/** The names people here already use, and those that have a picture. */
export const knownEffects = (tokens: Token[]) =>
  [...new Set([...tokens.flatMap(t => t.effects ?? []).map(e => e.name.toLowerCase()), ...picturedEffects()])].sort();

export function Effects({ token: t }: { token: Token }) {
  const role = useTable(s => s.role), myKey = useTable(s => s.myKey), light = useLight(), made = useTable(s => s.system.effects);   // a light table has no effects
  // who keeps an effect going, if their token is on this screen
  const holder = useTable(s => { const by = new Set((t.effects ?? []).flatMap(e => (e.held ? [e.held] : [])));
    return !by.size ? "" : JSON.stringify(Object.fromEntries(Object.values(s.tokens).flatMap(k => (k.effects ?? []).filter(e => by.has(e.id)).map(e => [e.id, k.name || tr("adventure.thisToken")])))); });
  const heldBy: Record<string, string> = holder ? JSON.parse(holder) : {};
  const [adding, setAdding] = useState(false);
  const { run, notice } = useAction((e: Effect) => removeEffect(t.id, e.id), err => err.message);
  const counted = useAction((e: Effect, by: 1 | -1) => countEffect(t.id, e.id, by), err => err.message);
  const countFor = (e: Effect) => (e.uses ? { n: e.uses.left, of: e.uses.n } : (n => (n === null ? undefined : { n }))(countOf(e, made.find(x => x.name.toLowerCase() === e.name.toLowerCase()))));

  return (
    <div className="effects">
      {(t.effects ?? []).map(e => {
        const may = canRemoveEffect(role, myKey, t, e);
        return <Chip key={e.id} effect={e} tied={e.from ? t.effects?.find(x => x.id === e.from)?.name : undefined} heldBy={e.held && heldBy[e.held]} count={countFor(e)}
                     onStep={may ? by => void counted.run(e, by) : undefined} onRemove={may ? () => void run(e) : undefined} />;
      })}
      {canAddEffects(role) && !light && (
        <button type="button" className={adding ? "effect-add active" : "effect-add"} title={tr("adventure.addEffect")}
                aria-label={tr("adventure.addEffectTo", { name: t.name || tr("adventure.thisToken") })} aria-expanded={adding} onClick={() => setAdding(!adding)}>+</button>
      )}
      {adding && <NewEffect token={t} done={() => setAdding(false)} />}
      <InlineNotice notice={notice ?? counted.notice} />
    </div>
  );
}

/** `tied`: the effect that brought it, which it ends with. `heldBy`: who keeps it going. `count`: the count it keeps, or an action's uses left (of `of`). */
function Chip({ effect: e, tied, heldBy, count, onStep, onRemove }: { effect: Effect; tied?: string; heldBy?: string; count?: { n: number; of?: number }; onStep?: (by: 1 | -1) => void; onRemove?: () => void }) {
  const book = useTable(s => s.system.effects), look = effectLook(e.name, book), symbol = effectSymbol(e.name, book);
  const lasts = tied ? tr("adventure.tiedTo", { name: e.name, with: tied }) : e.until ? `${e.name}: ${lastsText(e.until)}` : e.turns === null ? e.name : tn("adventure.turnsMore", e.turns, { name: e.name });
  return (
    <span className={tied ? "effect-chip tied" : "effect-chip"} style={{ borderColor: look.color }} title={[lasts, e.hold, heldBy && tr("adventure.heldBy", { name: heldBy })].filter(Boolean).join(" · ")}>
      {look.icon && <img src={look.icon} alt="" />}
      {symbol && <span aria-hidden="true">{symbol}</span>}
      {e.name}{e.texts && Object.keys(e.texts).length > 0 && <small className="effect-words">{textsText(e.texts)}</small>}{e.turns !== null && <b>{e.turns}</b>}
      {count && (
        <span className="effect-count">
          {onStep && <button type="button" aria-label={tr("adventure.countDown", { effect: e.name })} title={tr("adventure.countDown", { effect: e.name })} onClick={() => onStep(-1)}>−</button>}
          <i>{count.of === undefined ? count.n : `${count.n}/${count.of}`}</i>
          {onStep && <button type="button" aria-label={tr("adventure.countUp", { effect: e.name })} title={tr("adventure.countUp", { effect: e.name })} onClick={() => onStep(1)}>+</button>}
        </span>
      )}
      {onRemove && <button type="button" aria-label={tr("adventure.removeEffect", { effect: effectText(e) })} title={tr("common.remove")} onClick={onRemove}>×</button>}
    </span>
  );
}

const signed = (v: EffectValue) => valueText(v).replace(/^-/, "−");
/** One of the master's effects, as the drop-down shows it: its name, and what it changes. */
export const effectOption = (e: TableEffect) => {
  const mods = [e.duration && lastsText(e.duration), ...e.mods.slice(0, 3).map(m => `${m.rollable} ${signed(m.value)}${m.type ? ` ${m.type}` : ""}`)].filter(Boolean).join(", ");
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
