import { Fragment, useEffect, useState } from "react";
import { attackFor, netLuck, shownTotal, bestOf, checkRoll, goalIn, skillOf, spentText, testOf, damageParts, effectsOn, formulasText, hitAmount, runsTable, worstOf, type Die, type Goal, type Roll, type RolledDice, type RollPart, type Rolls, type Targeted, type HitReact } from "@criticaltable/shared";
import { answerOpposed, answerSave, applyRoll, rerollRoll, markSaved, spendArmor, reactToHit, rollerLuck, takeHit, taggedBonus, withEffects } from "../../store/actions";
import { reactionsOfToken, sheetOfToken, type Reaction } from "../sheets/sheetValues";
import { degreeText, withBonus } from "../../../shared/effectMods";
import { toast } from "../../../shared/notice";
import { aim, mayEdit, ownResources, table } from "../../store/tableStore";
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
function outcome({ goal, total }: Pick<Roll, "goal" | "total">): string {
  if (!goal) return "";
  return goal.each ? (total === 1 ? "success" : "successes") : goal.passed ? "success" : "failure";
}

/** What a kept roll was rolled against, when it's a pool or under a number. */
function goalOf({ expression, total }: { expression: string; total: number }): Goal | undefined {
  const g = goalIn(expression);
  return g ? { ...g, ...(g.op === ">=" ? { each: true as const } : {}), passed: g.op === ">=" ? total > 0 : total <= g.value } : undefined;
}

/** A token's save by its name, from its sheet: the table's dice and the save's modifier (with its effects, and what its size adds against
 *  a roll with these `tags`); without it, the dice alone. */
async function saveDice(token: string, name: string, rolls: Rolls, tags: string[] = []): Promise<string> {
  const { rollables, numberOf } = await sheetOfToken(token).catch(() => ({ rollables: [], numberOf: () => undefined }));
  const same = (a: string, b: string) => a.trim().normalize("NFC").toLowerCase() === b.trim().normalize("NFC").toLowerCase();
  const called = rollables.filter(x => x.roll && x.kind !== "damage" && (same(x.label, name) || x.aka?.some(a => same(a, name))));
  const r = called.find(x => x.kind !== "attack") ?? called[0];              // the skill, not an attack of its name
  const more = taggedBonus(token, [r?.label ?? name], tags).bonus;
  if (!r) return checkRoll(rolls, (numberOf(name) ?? 0) + more, netLuck(rolls, rollerLuck(token, [name])));
  const w = withEffects(r, token);
  return withBonus(testOf(rolls, w.rollable.roll, netLuck(rolls, w.luck)), more);
}

/** What a reaction says: "Durão (2 PM): halves the damage". */
export function reactionText(r: Reaction, resources: { id: number; name: string }[]) {
  const cost = r.costs.map(c => `${c.n} ${resources.find(x => x.id === c.res)?.name ?? ""}`.trim()).join(", ");
  return `${r.name}${cost ? ` (${cost})` : ""}: ${tr(`gm.actions.whenHit.${r.does}`)}${r.does !== "half" && r.n !== undefined ? ` ${r.n}` : ""}`;
}

/** The reaction with its options taken `times[i]` times: each adds to every cost and to the amount. */
export function withReactionOptions(r: Reaction, times: readonly number[]): Reaction {
  let cost = 0, adds = 0;
  (r.options ?? []).forEach((o, i) => { const k = Math.max(0, Math.min(o.times, Math.round(times[i] ?? 0))); cost += o.cost * k; adds += o.adds * k; });
  return { ...r, costs: r.costs.map(c => ({ ...c, n: Math.max(0, c.n + cost) })), ...(r.n !== undefined ? { n: Math.max(0, r.n + adds) } : {}) };
}

/** The resources a token lacks to pay a reaction's costs ("PM"); none when it can pay, or for those who run the table (no limit). */
function shortOf(r: Reaction, res: Record<string, { v: number | null; m: number | null } | undefined> | undefined, resources: { id: number; name: string }[]): string[] {
  if (runsTable(table.getState().role)) return [];
  const need = new Map<number, number>();
  for (const c of r.costs) need.set(c.res, (need.get(c.res) ?? 0) + c.n);
  return [...need].filter(([id, n]) => n > 0 && (res?.[String(id)]?.v ?? res?.[String(id)]?.m ?? 0) < n).map(([id]) => resources.find(x => x.id === id)?.name ?? "");
}

/** One reaction's button and, when it has options, how many times to take each (no more than the token can pay). */
function ReactionButton({ r, tk, name, used, onUse }: { r: Reaction; tk: string; name: string; used: boolean; onUse: (r: Reaction) => void }) {
  const resources = useTable(s => s.resources), res = useTable(s => s.tokens[tk]?.res), [times, setTimes] = useState<number[]>([]);
  const now = withReactionOptions(r, times), short = used ? [] : shortOf(now, res, resources);
  const set = (i: number, n: number) => {
    const v = [...times]; v[i] = Math.max(0, Math.min(r.options![i]!.times, Math.round(n || 0)));
    while (v[i]! > 0 && shortOf(withReactionOptions(r, v), res, resources).length) v[i]!--;
    setTimes(v);
  };
  return (
    <div className="chat-hits-save">
      <button type="button" className="grey-button chat-hits-apply" aria-pressed={used} disabled={short.length > 0} onClick={() => onUse(now)}>
        {name}: {reactionText(now, resources)}{short.length > 0 && ` · ${tr("chat.reactShort", { res: short.join(", ") })}`}
      </button>
      {!used && short.length === 0 && r.options?.map((o, i) => (
        <label key={i} className="chat-react-option" title={tr("chat.reactOptionHint")}>
          {o.name} ×<input type="number" min={0} max={o.times} value={times[i] ?? 0} onChange={e => set(i, Number(e.target.value))} />
        </label>
      ))}
    </div>
  );
}

/**
 * A hit token's sheet entries for being hit (halve or cut the damage; raise its defense, when an attack hit it), for its controller:
 * one at a time, pressed again to take it off. Its options (pay more, cut more) are picked before pressing it.
 */
function Reactions({ t, id, tk }: { t: Targeted; id: number; tk: string }) {
  const [list, setList] = useState<Reaction[] | null>(null);
  const attacked = !!t.attack && !t.vs && t.hits.some(h => h.token === tk && h.outcome !== undefined);
  useEffect(() => { let on = true; reactionsOfToken(tk).then(r => on && setList(r.filter(x => x.does !== "save")), () => {}); return () => { on = false; }; }, [tk]);
  const used = t.hits.find(h => h.token === tk && h.react)?.react, name = t.hits.find(h => h.token === tk)?.name ?? "Token";
  const resources = useTable(s => s.resources), res = useTable(s => s.tokens[tk]?.res);
  const fits = (r: Reaction) => (r.does === "defense" ? attacked : !t.noDamage && t.hits.some(h => h.token === tk && h.outcome !== "miss"));
  // the roll waits for it (System -> Rolls): with no reaction that fits and that it can pay, it takes it at once
  const asked = !t.applied && !!t.reacting?.ask.includes(tk), none = !!list && !list.some(r => fits(r) && !shortOf(r, res, resources).length);
  useEffect(() => { if (asked && none) takeHit(id, tk).catch(() => {}); }, [asked, none, id, tk]);
  return (
    <>
      {(list ?? []).filter(r => (used ? used.name.toLowerCase() === r.name.toLowerCase() : fits(r))).map(r => (
        <ReactionButton key={r.name} tk={tk} r={used ? { ...r, ...(used.n !== undefined ? { n: used.n } : {}), costs: used.costs ?? r.costs, options: undefined } : r}
                        name={name} used={!!used}
                        onUse={x => reactToHit(id, tk, { name: x.name, does: x.does as HitReact["does"], ...(x.n !== undefined ? { n: x.n } : {}), costs: x.costs })} />
      ))}
      {asked && !none && <button type="button" className="grey-button chat-hits-apply" onClick={() => takeHit(id, tk).catch(err => toast((err as Error).message, "err"))}>{tr("chat.takeHit", { name })}</button>}
    </>
  );
}

/** What a roll on targets did: each target, and (to those who run the table) Apply or Undo. */
function Hits({ t, id, author }: { t: Targeted; id: number; author?: string }) {
  const tokens = useTable(s => s.tokens), mine = useTable(s => !!author && s.myKey === author);
  const runs = useTable(s => runsTable(s.role)), save = useTable(s => s.system.targets.save), sign = t.way === "hurt" ? "−" : "+";
  // the saving throw an effect asks its targets for: they roll it, and those who run the table mark who made it
  // (a critical's own effects only reach those it crits)
  const landed = (tk: string) => effectsOn(t.effects ?? [], t.hits.some(h => h.token === tk && h.outcome === "crit"));
  const save_ = t.effects?.find(e => e.save)?.save ?? "";
  const crits = t.attack?.outcome === "crit" || t.hits.some(h => h.outcome === "crit"), usual = (t.effects ?? []).filter(e => !e.crit);
  // an effect's formulas, with the caster's values: "Aura (3): +5+%CHA = +9 HP each turn"
  const book = useTable(s => s.system.effects);
  const effectText = (e: NonNullable<Targeted["effects"]>[number]) => {
    const f = formulasText(book.find(b => b.name.toLowerCase() === e.name.toLowerCase()), e.vars);
    return `${e.turns ? `${e.name} (${e.turns})` : e.name}${e.with ? ` + ${e.with.join(", ")}` : ""}${f ? `: ${f}` : ""}`;
  };
  // what the critical did besides more damage: its type, and its own effects
  const onCrit = crits ? [...(t.attack?.crit?.type && !t.noDamage ? [t.attack.crit.type] : []), ...(t.effects ?? []).filter(e => e.crit).map(effectText)] : [];
  // effects alone: no resource moved, so no "HP 0" under each name
  const bare = t.noDamage && !t.attack && !!(t.effects?.length || t.remove?.length || t.act);
  // a saving throw an effect asked for by itself: what comes of it
  const act = t.act && [
    ...(t.effects ?? []).map(e => `+${effectText(e)}`), t.act.count && `${t.act.name} ${t.act.count > 0 ? "+" : "−"}${Math.abs(t.act.count)}`,
    t.act.end && tr("chat.act.ends", { name: t.act.name }), t.act.remove?.length && `${tr("chat.removes")}: ${t.act.remove.join(", ")}`,
  ].filter(Boolean).join(", ");
  // a save the targets roll (System -> Rolls): who still has to; their own open its pop-up, the master may roll them all from the sheets
  const asked = t.save, rolls = useTable(s => s.system.rolls), nameOf = (tk: string) => t.hits.find(h => h.token === tk)?.name ?? "Token";
  const rollAll = async () => {
    for (const tk of asked?.ask ?? []) {
      try { await answerSave(id, tk, await saveDice(tk, asked!.name, rolls, t.tags)); }
      catch (err) { toast(`${nameOf(tk)}: ${(err as Error).message}`, "err"); }
    }
  };
  // an opposed roll (a maneuver): who still has to answer; the master may roll them all, each with its best of the names
  const vs = t.vs;
  const opposeAll = async () => {
    for (const tk of vs?.ask ?? []) {
      try {
        const tries = await Promise.all(vs!.names.map(async name => ({ name, dice: await saveDice(tk, name, rolls, t.tags) })));
        const best = tries.reduce((a, b) => (skillOf(b.dice) > skillOf(a.dice) ? b : a));
        await answerOpposed(id, tk, best.dice, best.name);
      } catch (err) { toast(`${nameOf(tk)}: ${(err as Error).message}`, "err"); }
    }
  };
  // what a target takes before its resistances and armor: said while the roll waits, and to players
  useTable(s => s.resources);
  const takes = (h: Targeted["hits"][number]) => hitAmount(t, h, save, name => {
    const on = tokens[h.token], r = on && ownResources(on).find(x => x.name.toLowerCase() === name.toLowerCase()), v = r && on.res?.[String(r.id)];
    return v ? v.v ?? v.m : null;
  });
  const answerVs = (tk: string) => aim({ way: "save", dice: "", label: vs!.names.join(", "), secret: false, roller: tk, answer: { msg: id, token: tk, vs: vs!.names, tags: t.tags } });
  return (
    <div className={t.applied ? "chat-hits" : "chat-hits waiting"}>
      {t.second && <p className="chat-hits-attack">{t.element || tr("chat.element")}: {t.second.expression} = <strong>{Math.max(0, t.second.total)}</strong></p>}
      {t.second && <DiceRow r={t.second} />}
      {t.more?.map((m, i) => <Fragment key={i}><p className="chat-hits-attack">{m.kind || tr("chat.damage")}: {m.expression} = <strong>{Math.max(0, m.total)}</strong>{m.only && ` (${[...new Set(t.hits.filter(h => m.only!.includes(h.token)).map(h => h.name))].join(", ")})`}</p><DiceRow r={m} /></Fragment>)}
      {!t.second && !t.more?.length && (t.type || t.element || t.tags?.length) && <p className="chat-hits-attack">{[t.type, t.element, ...(t.tags ?? [])].filter(Boolean).join(" · ")}</p>}
      {(t.second || !!t.more?.length) && !!t.tags?.length && <p className="chat-hits-attack">{t.tags.join(" · ")}</p>}
      {!!t.pierce && <p className="chat-hits-attack">{t.pierce >= 999 ? tr("chat.piercesAll") : tr("chat.pierces", { n: t.pierce })}</p>}
      {t.entered && <p className="chat-hits-attack">{tr("chat.enteredArea")}</p>}
      {t.hits.length > 0 && <ul>
        {t.hits.map((h, i) => (
          <li key={i} data-outcome={h.outcome}>{h.name} {!bare && <small>{h.resName}</small>} {h.outcome && <em>{tr(vs ? `chat.opposed.${h.outcome === "miss" ? "resisted" : "won"}` : `chat.${h.outcome}`)}{h.times ? ` ×${h.times}` : ""}</em>} {h.net !== undefined && t.attack && t.hits.find(x => x.token === h.token) === h && <small title={attackFor(t.attack, h).expression}>{levelMark(h.net - (t.attack.net ?? 0))} {attackFor(t.attack, h).total}</small>} {h.opposed && t.hits.find(x => x.token === h.token) === h && <><DiceLine name={h.opposed.name} r={h.opposed} />{!!h.opposed.ties && <small> · {tr("chat.opposed.ties", { n: h.opposed.ties, mine: "" })}<DiceLine r={{ expression: t.attack?.expression ?? "", total: h.opposed.mine ?? 0, ...h.opposed.mineDice }} /></small>}</>} {h.chance && <small>{tr("chat.missChance", { of: h.chance.of, rolled: h.chance.rolled })}</small>} {h.against && t.attack?.defense && t.hits.find(x => x.token === h.token) === h && <small>{tr("chat.target.otherDefense", { name: t.attack.defense, used: h.against })}</small>} {h.factor !== undefined && <em>×{h.factor === 0.5 ? "½" : h.factor}</em>} {h.rolled && t.hits.find(x => x.token === h.token) === h && <DiceLine name={asked?.name} r={h.rolled} />} {h.degree ? <em title={degreeText(h.degree)}>{h.degree.name}</em> : h.saved && <em>{tr("chat.saved")}</em>} {h.armor === "used" && t.hits.find(x => x.token === h.token) === h && <em>{tr("chat.armorUsed")}</em>} {h.react && t.hits.find(x => x.token === h.token) === h && <em>{h.react.name}{h.react.does === "defense" ? ` +${h.react.n ?? 0}` : ""}</em>} <strong>{bare ? "" : h.delta !== undefined && t.applied ? `${h.delta > 0 ? "+" : h.delta < 0 ? "−" : ""}${Math.abs(h.delta)}` : h.outcome === "miss" || t.noDamage || (vs && !h.outcome) ? "" : `${sign}${takes(h)}`}</strong></li>
        ))}
      </ul>}
      {t.applied && [...new Set(t.hits.filter(h => h.armor === "can").map(h => h.token))].filter(tk => runs || (tokens[tk] && mayEdit(tokens[tk]!))).map(tk => (
        <button key={tk} type="button" className="grey-button chat-hits-apply" onClick={() => spendArmor(id, tk)}>{tr("chat.useArmor", { name: t.hits.find(h => h.token === tk)!.name })}</button>
      ))}
      {t.way === "hurt" && [...new Set(t.hits.filter(h => h.outcome !== "miss" || h.react).map(h => h.token))].filter(tk => runs || (tokens[tk] && mayEdit(tokens[tk]!))).map(tk => (
        <Reactions key={tk} t={t} id={id} tk={tk} />
      ))}
      {!t.applied && !!t.reacting?.ask.length && <p className="chat-hits-attack">{tr("chat.reactWaiting", { names: t.reacting.ask.map(nameOf).join(", ") })}</p>}
      {act && <p className="chat-hits-effects">{tr(t.act!.made ? "chat.act.made" : "chat.act.failed", { what: act })}</p>}
      {!act && usual.length > 0 && <p className="chat-hits-effects">{usual.map(effectText).join("; ")}</p>}
      {onCrit.length > 0 && <p className="chat-hits-effects">{tr("chat.onCrit.did", { what: onCrit.join("; ") })}</p>}
      {t.remove?.length ? <p className="chat-hits-effects">{tr("chat.removes")}: {t.remove.join(", ")}</p> : null}
      {t.did?.map((d, i) => <p key={i} className="chat-hits-attack">{t.hits.find(h => h.token === d.token)?.name ?? (tokens[d.token]?.name || "Token")}: {[
        d.off?.length && tr("chat.effectsEnded", { names: d.off.join(", ") }), ...(d.kept ?? []).map(k => tr("chat.effectImmune", { name: k.name, by: k.by })),
      ].filter(Boolean).join(" · ")}</p>)}
      {vs && <p className="chat-hits-attack">{tr("chat.opposedAsked", { names: vs.names.join(", ") })}{vs.ask.length > 0 && ` · ${tr("chat.saveWaiting", { names: vs.ask.map(nameOf).join(", ") })}`}</p>}
      {vs && vs.ask.filter(tk => tokens[tk] && mayEdit(tokens[tk]!)).map(tk => (
        <button key={tk} type="button" className="grey-button chat-hits-apply" onClick={() => answerVs(tk)}>{tr("chat.rollOpposed", { name: nameOf(tk) })}</button>
      ))}
      {vs && runs && vs.ask.length > 1 && <button type="button" className="grey-button chat-hits-apply" onClick={() => void opposeAll()}>{tr("chat.rollAllOpposed")}</button>}
      {asked && <p className="chat-hits-attack">{tr("chat.saveAsked", { save: asked.name, dc: asked.dc })}{asked.ask.length > 0 && ` · ${tr("chat.saveWaiting", { names: asked.ask.map(nameOf).join(", ") })}`}</p>}
      {asked && asked.ask.filter(tk => tokens[tk] && mayEdit(tokens[tk]!)).map(tk => (
        <button key={tk} type="button" className="grey-button chat-hits-apply" onClick={() => aim({ way: "save", dice: "", label: asked.name, secret: false, roller: tk, answer: { msg: id, token: tk, tags: t.tags } })}>{tr("chat.rollSave", { name: nameOf(tk), save: asked.name })}</button>
      ))}
      {asked && runs && asked.ask.length > 1 && <button type="button" className="grey-button chat-hits-apply" onClick={() => void rollAll()}>{tr("chat.rollAllSaves")}</button>}
      {(asked || save_) && !t.void && [...new Set(t.hits.filter(h => h.outcome !== "miss").map(h => h.token))].map(tk => {
        const h = t.hits.find(x => x.token === tk)!, own = !!tokens[tk] && mayEdit(tokens[tk]!);
        if ((!own && !runs) || (!asked && !landed(tk).some(e => e.save))) return null;
        return (
          <div key={tk} className="chat-hits-save">
            {own && !asked && <button type="button" className="grey-button" onClick={() => aim({ way: "save", dice: "", label: save_, secret: false, roller: tk })}>{tr("chat.rollSave", { name: h.name, save: save_ })}</button>}
            {runs && <button type="button" className="grey-button" aria-pressed={!!h.saved} onClick={() => markSaved(id, tk, !h.saved)}>{tr(h.saved ? "chat.notSaved" : "chat.markSaved", { name: h.name })}</button>}
          </div>
        );
      })}
      {!t.applied && <small>{tr(t.void ? "chat.act.void" : "chat.notApplied")}</small>}
      {!!t.again && <small>{tr("chat.rolledAgain", { n: t.again })}</small>}
      {!t.applied && !t.act && (runs || mine) && <button type="button" className="grey-button chat-hits-apply" onClick={() => rerollRoll(id)}>{tr("chat.rollAgain")}</button>}
      {runs && !t.void && t.hits.length > 0 && <button type="button" className="grey-button chat-hits-apply" onClick={() => applyRoll(id, !t.applied)}>{t.applied ? tr("chat.undo") : tr("chat.apply")}</button>}
    </div>
  );
}

/** An attack that's better, or worse, than the one shown first (for the targets whose effects make it so). */
const levelMark = (n: number) => (n > 0 ? "▲" : "▼");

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

/** A kept roll's dice and numbers, under its line; nothing for an older one, or one with no dice. */
function DiceRow({ r }: { r: { expression: string; total: number } & RolledDice }) {
  return r.parts?.some(p => p.kind === "dice") ? <div className="chat-roll-parts chat-attack-dice"><Parts parts={r.parts} goal={goalOf(r)} math={r.math} /></div> : null;
}
/** The same inside a line of text: "Fortitude [7] + 5 = 12"; without dice, its name and total. */
function DiceLine({ name, r }: { name?: string | undefined; r: { expression: string; total: number } & RolledDice }) {
  const dice = r.parts?.some(p => p.kind === "dice");
  return (
    <small className="chat-dice-line" title={r.expression}>{name && `${name} `}{dice && <>{r.math && `${r.expression} `}<span className="chat-roll-parts"><Parts parts={r.parts!} goal={goalOf(r)} math={r.math} /></span> = </>}<b>{r.total}</b></small>
  );
}

/** An attack's damage on a critical with no target: its own critical damage for the first part, else the parts times its multiplier. */
const critTotal = (t: Targeted) => {
  const parts = damageParts(t), k = t.attack?.times ?? 1;
  return Math.floor((t.critical ? t.critical.total : parts[0]!.amount * k) + parts.slice(1).reduce((n, p) => n + p.amount * (p.once ? 1 : k), 0));
};

/** A roll: each die, and the total. */
export function RollResult({ roll: r, id, author }: { roll: Roll; id: number; author?: string }) {
  const rolls = useTable(s => s.system.rolls), n = natural(r, rolls), { goal } = r, warnsSpent = useTable(s => s.system.actions.spending !== "count");
  // the attack's own number, when it's a pool or under it
  const hit = r.targeted?.attack, hitGoal = hit && goalOf(hit);
  // the critical's own damage; when nobody takes the usual one, that fades
  const critical = r.targeted?.critical, landed = r.targeted?.hits.filter(h => h.outcome !== "miss") ?? [];
  const replaced = !!critical && (landed.length ? landed.every(h => h.outcome === "crit") : hit?.outcome === "crit");
  return (
    <div className="chat-roll-result">
      {r.targeted?.attack && <>
        <p className="chat-hits-attack">{tr("chat.attackTest")}: {r.targeted.attack.expression !== String(r.targeted.attack.total) && `${r.targeted.attack.expression} = `}<strong>{r.targeted.attack.total}</strong>{hitGoal && ` ${outcome({ goal: hitGoal, total: r.targeted.attack.total })}`}{r.targeted.attack.defense && ` ${tr("chat.target.vs", { name: r.targeted.attack.defense })}`}{r.targeted.attack.natural !== undefined && ` (${tr("chat.naturalCritical", { n: r.targeted.attack.natural })})`}</p>
        <DiceRow r={r.targeted.attack} />
        {r.targeted.attack.others?.map(o => <Fragment key={o.net}>
          <p className="chat-hits-attack">{levelMark(o.net - (r.targeted!.attack!.net ?? 0))} {o.expression} = <strong>{o.total}</strong>{o.natural !== undefined && ` (${tr("chat.naturalCritical", { n: o.natural })})`}</p>
          <DiceRow r={o} />
        </Fragment>)}
        {r.targeted.attack.outcome && <p className="chat-hits-attack" data-outcome={r.targeted.attack.outcome}><em>{tr(`chat.${r.targeted.attack.outcome}`)}{r.targeted.attack.times ? ` ×${r.targeted.attack.times}` : ""}</em>{r.targeted.attack.outcome === "crit" && !r.targeted.noDamage && <> <strong>{critTotal(r.targeted)}</strong></>}</p>}
      </>}
      <div className="chat-roll-top">
        <span className="chat-roll-expr">{r.targeted?.noDamage ? tr(!r.targeted.attack && (r.targeted.effects?.length || r.targeted.remove?.length || r.targeted.act) ? "chat.effects" : r.targeted.way === "hurt" ? "chat.noDamage" : "chat.noHealing") : <>{r.targeted && `${(r.targeted.second || r.targeted.more?.length) && (r.targeted.type || r.targeted.element) ? r.targeted.type || r.targeted.element : tr(r.targeted.way === "hurt" ? "chat.damage" : "chat.healing")}: `}{r.expression}</>}</span>
        {r.label && <span className="chat-roll-label">{serverText(r.label)}</span>}
      </div>
      {!r.targeted?.noDamage && <>
      <div className="chat-roll-parts">
        <Parts parts={r.parts} goal={goal} math={r.math} />
        {!!r.times && <span className="chat-op">×{r.times}</span>}
      </div>
      <div className={`chat-total${n ? (n.best ? " crit" : " fumble") : ""}${replaced ? " replaced" : ""}`} title={replaced ? tr("chat.criticalReplaces") : undefined} data-natural={n ? `natural ${n.shown}` : undefined}>{shownTotal(r)}
        {goal && <small className={goal.passed ? "passed" : "failed"}> {outcome(r)}</small>}
      </div>
      {critical && <>
        <span className="chat-roll-expr">{tr("chat.criticalDamage")}: {critical.expression}</span>
        {critical.parts && <div className="chat-roll-parts"><Parts parts={critical.parts} math={critical.math} /></div>}
        <div className="chat-total">{critical.total}</div>
      </>}
      </>}
      {!!r.targeted?.spent?.length && <p className="chat-hits-attack chat-spent" data-back={r.targeted.spent.every(s => s.back) || undefined}>{spentText(r.targeted.spent, warnsSpent)}</p>}
      {r.targeted && <Hits t={r.targeted} id={id} author={author} />}
    </div>
  );
}
