import { Fragment } from "react";
import { bestOf, damageParts, formulasText, runsTable, SAVE_FACTOR, worstOf, type Die, type Goal, type Roll, type RollPart, type Rolls, type Targeted } from "@criticaltable/shared";
import { applyRoll, markSaved, spendArmor } from "../../store/actions";
import { aim, mayEdit } from "../../store/tableStore";
import { serverText, t as tr } from "../../../i18n/i18n";
import { useTable } from "../../store/useTable";

type DicePart = Extract<RollPart, { kind: "dice" }>;

/** A pool's dice: those that succeeded (and failed, when failures count). Fate dice show −, blank or +. */
function dieClass(d: Die, p: DicePart, goal?: Goal) {
  const high = p.fate ? 1 : p.sides, low = p.fate ? -1 : 1;
  const max = goal?.each ? d.value >= goal.value : d.value === high, min = goal?.each ? p.fails !== undefined && d.value <= p.fails : d.value === low;
  return ["chat-die", !d.kept && "dropped", d.rerolled && "rerolled", d.extra && "extra", d.kept && max && "max", d.kept && min && "min"].filter(Boolean).join(" ");
}
const face = (d: Die, p: DicePart) => (p.fate ? (d.value > 0 ? "+" : d.value < 0 ? "−" : "0") : d.value);

/** The main dice at their best or at their worst get called out; a pool's don't. */
function natural(r: Roll, rolls: Rolls): { shown: number; best: boolean } | null {
  const main = r.parts.find((p): p is DicePart => p.kind === "dice" && !p.fate && p.sides === rolls.die), kept = main?.rolls.filter(d => d.kept) ?? [];
  if (r.fixed || rolls.way === "pool" || r.goal?.each || kept.length !== rolls.count) return null;
  const shown = kept.reduce((s, d) => s + d.value, 0);
  return shown === bestOf(rolls) || shown === worstOf(rolls) ? { shown, best: shown === bestOf(rolls) } : null;
}
function outcome({ goal, total }: Roll): string {
  if (!goal) return "";
  return goal.each ? (total === 1 ? "success" : "successes") : goal.passed ? "success" : "failure";
}

/** What a roll on targets did: each target, and (to those who run the table) Apply or Undo. */
function Hits({ t, id }: { t: Targeted; id: number }) {
  const tokens = useTable(s => s.tokens);
  const runs = useTable(s => runsTable(s.role)), save = useTable(s => s.system.targets.save), sign = t.way === "hurt" ? "−" : "+";
  // the saving throw an effect asks its targets for: they roll it, and those who run the table mark who made it
  const save_ = t.effects?.find(e => e.save)?.save ?? "";
  // an effect's formulas, with the caster's values: "Aura (3): +5+%CHA = +9 HP each turn"
  const book = useTable(s => s.system.effects);
  const effectText = (e: NonNullable<Targeted["effects"]>[number]) => {
    const f = formulasText(book.find(b => b.name.toLowerCase() === e.name.toLowerCase()), e.vars);
    return `${e.turns ? `${e.name} (${e.turns})` : e.name}${f ? `: ${f}` : ""}`;
  };
  // effects alone: no resource moved, so no "HP 0" under each name
  const bare = t.noDamage && !t.attack && !!t.effects?.length;
  return (
    <div className={t.applied ? "chat-hits" : "chat-hits waiting"}>
      {t.second && <p className="chat-hits-attack">{t.element || tr("chat.element")}: {t.second.expression} = <strong>{t.second.total}</strong></p>}
      {t.more?.map((m, i) => <p key={i} className="chat-hits-attack">{m.kind || tr("chat.damage")}: {m.expression} = <strong>{m.total}</strong></p>)}
      {!t.second && !t.more?.length && (t.type || t.element || t.tags?.length) && <p className="chat-hits-attack">{[t.type, t.element, ...(t.tags ?? [])].filter(Boolean).join(" · ")}</p>}
      {(t.second || !!t.more?.length) && !!t.tags?.length && <p className="chat-hits-attack">{t.tags.join(" · ")}</p>}
      {t.entered && <p className="chat-hits-attack">{tr("chat.enteredArea")}</p>}
      <ul>
        {t.hits.map((h, i) => (
          <li key={i} data-outcome={h.outcome}>{h.name} {!bare && <small>{h.resName}</small>} {h.outcome && <em>{tr(`chat.${h.outcome}`)}{h.times ? ` ×${h.times}` : ""}</em>} {h.chance && <small>{tr("chat.missChance", { of: h.chance.of, rolled: h.chance.rolled })}</small>} {h.factor !== undefined && <em>×{h.factor === 0.5 ? "½" : h.factor}</em>} {h.saved && <em>{tr("chat.saved")}</em>} {h.armor === "used" && t.hits.find(x => x.token === h.token) === h && <em>{tr("chat.armorUsed")}</em>} <strong>{bare ? "" : h.delta !== undefined && t.applied ? `${h.delta > 0 ? "+" : h.delta < 0 ? "−" : ""}${Math.abs(h.delta)}` : h.outcome === "miss" || t.noDamage ? "" : `${sign}${Math.floor(damageParts(t).reduce((n, p) => n + p.amount, 0) * (h.times ?? 1) * (h.factor ?? 1) * (h.saved ? SAVE_FACTOR[save] : 1))}`}</strong></li>
        ))}
      </ul>
      {t.applied && [...new Set(t.hits.filter(h => h.armor === "can").map(h => h.token))].filter(tk => runs || (tokens[tk] && mayEdit(tokens[tk]!))).map(tk => (
        <button key={tk} type="button" className="grey-button chat-hits-apply" onClick={() => spendArmor(id, tk)}>{tr("chat.useArmor", { name: t.hits.find(h => h.token === tk)!.name })}</button>
      ))}
      {t.effects?.length ? <p className="chat-hits-effects">{t.effects.map(effectText).join("; ")}</p> : null}
      {save_ && [...new Set(t.hits.filter(h => h.outcome !== "miss").map(h => h.token))].map(tk => {
        const h = t.hits.find(x => x.token === tk)!, own = !!tokens[tk] && mayEdit(tokens[tk]!);
        if (!own && !runs) return null;
        return (
          <div key={tk} className="chat-hits-save">
            {own && <button type="button" className="grey-button" onClick={() => aim({ way: "save", dice: "", label: save_, secret: false, roller: tk })}>{tr("chat.rollSave", { name: h.name, save: save_ })}</button>}
            {runs && <button type="button" className="grey-button" aria-pressed={!!h.saved} onClick={() => markSaved(id, tk, !h.saved)}>{tr(h.saved ? "chat.notSaved" : "chat.markSaved", { name: h.name })}</button>}
          </div>
        );
      })}
      {!t.applied && <small>{tr("chat.notApplied")}</small>}
      {runs && <button type="button" className="grey-button chat-hits-apply" onClick={() => applyRoll(id, !t.applied)}>{t.applied ? tr("chat.undo") : tr("chat.apply")}</button>}
    </div>
  );
}

/** Each die of a roll, and the numbers added. */
function Parts({ parts, goal, math }: { parts: Roll["parts"]; goal?: Roll["goal"]; math?: boolean }) {
  return <>{parts.map((p, i) => (
    <Fragment key={i}>
      {!math && (i > 0 || p.sign < 0) && <span className="chat-op">{p.sign < 0 ? "−" : "+"}</span>}
      {p.kind === "number" ? <span className="chat-num">{p.value}</span> : (
        <span className="chat-dice" title={`${p.count}d${p.fate ? "F" : p.sides}${p.keep ?? ""}`}>
          {p.rolls.map((d, j) => <span key={j} className={dieClass(d, p, goal)}>{face(d, p)}</span>)}
        </span>
      )}
    </Fragment>
  ))}</>;
}

/** A roll: each die, and the total. */
export function RollResult({ roll: r, id }: { roll: Roll; id: number }) {
  const rolls = useTable(s => s.system.rolls), n = natural(r, rolls), { goal } = r;
  return (
    <div className="chat-roll-result">
      {r.targeted?.attack && <>
        <p className="chat-hits-attack">{tr("chat.attackTest")}: {r.targeted.attack.expression} = <strong>{r.targeted.attack.total}</strong>{r.targeted.attack.natural !== undefined && ` (${tr("chat.naturalCritical", { n: r.targeted.attack.natural })})`}</p>
        {r.targeted.attack.parts && <div className="chat-roll-parts chat-attack-dice"><Parts parts={r.targeted.attack.parts} /></div>}
      </>}
      <div className="chat-roll-top">
        <span className="chat-roll-expr">{r.targeted?.noDamage ? tr(!r.targeted.attack && r.targeted.effects?.length ? "chat.effects" : r.targeted.way === "hurt" ? "chat.noDamage" : "chat.noHealing") : <>{r.targeted && `${(r.targeted.second || r.targeted.more?.length) && (r.targeted.type || r.targeted.element) ? r.targeted.type || r.targeted.element : tr(r.targeted.way === "hurt" ? "chat.damage" : "chat.healing")}: `}{r.expression}</>}</span>
        {r.label && <span className="chat-roll-label">{serverText(r.label)}</span>}
      </div>
      {!r.targeted?.noDamage && <>
      <div className="chat-roll-parts">
        <Parts parts={r.parts} goal={goal} math={r.math} />
        {!!r.times && <span className="chat-op">×{r.times}</span>}
      </div>
      <div className={`chat-total${n ? (n.best ? " crit" : " fumble") : ""}`} data-natural={n ? `natural ${n.shown}` : undefined}>{r.total}
        {goal && <small className={goal.passed ? "passed" : "failed"}> {outcome(r)}</small>}
      </div>
      </>}
      {r.targeted && <Hits t={r.targeted} id={id} />}
    </div>
  );
}
