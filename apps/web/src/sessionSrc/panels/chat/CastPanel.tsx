// CastPanel.tsx — a sheet entry's action, cast by a token: what it is (its fields, its cost against the limit, its resistance) and
// its steps in order. A rolled step opens the chat's roll pop-up (TargetRoll) with its dice, this token rolling; words are said in
// the chat. On opening, the words before the first roll are said and that roll's pop-up opens; once a pop-up closes, the next step
// is offered. The cost goes with the first pop-up (spent there, or changed there); what the steps put on is kept going together, and
// an area drawn in one may be used again in the next ones. An action with options (enhancements) waits
// for them to be ticked: "Cast" (or a step) starts it, and they're said with the resistance. One with nothing to roll waits for
// "Cast" too, which pays its cost and starts its hold (concentration) by itself.
import { useEffect, useMemo, useRef, useState } from "react";
import { costsWithin, LIMITS, runsTable, saveOutcomeOf } from "@criticaltable/shared";
import grimoireIcon from "../../../../assets/grimoireIcon.png";
import { actionLasts, actionPicks, addedCost, castFacts, costResource, holdOf, optionText, stepDice, stepHit, timesOf, upkeepOf, withOptions, type ActionStep } from "../../../shared/sheet/action";
import { stepAimed } from "../sheets/entryAction";
import { toast } from "../../../shared/notice";
import { wrongText } from "../../../ui/sheets/JsonSheetForm";
import { addEffect, changeToken, removeDrawing, say, spendCells, spendUse } from "../../store/actions";
import { aim, cast, ownResources, table, tableRules, type Aim, type Cast } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

/** "Reflexos CD 15, metade": the resistance as the chat says it. */
export const resistText = (r: NonNullable<ReturnType<typeof castFacts>["resist"]>) =>
  `${r.save}${r.dc ? ` ${t("gm.actions.dc")} ${r.dc}` : ""}${r.onSuccess ? `, ${t(`gm.actions.onSuccess.${r.onSuccess}`)}` : r.outcome ? `, ${r.outcome}` : ""}`;

/** The resistance as the roll pop-up takes it: an outcomes list's option worked out (what's left of the damage, which effects stay). */
function resistFor(r: NonNullable<ReturnType<typeof castFacts>["resist"]>): NonNullable<Aim["resist"]> {
  const { outcome, ...rest } = r, o = outcome ? saveOutcomeOf(tableRules(), outcome) : undefined;
  return { ...rest, ...(o ? { outcome: o.name, ...(o.left ? { left: o.left } : {}), ...(o.effects ? { effects: o.effects } : {}) } : {}) };
}

const stepText = (s: ActionStep) => s.do === "say" ? s.label ?? ""
  : [s.hit && `${stepHit(s)} →`, s.dice ? stepDice(s) : s.formula, s.extra ? `+ ${s.extra}` : s.extraFormula && `+ ${s.extraFormula}`, s.label, s.notes?.map(n => `[${n}]`).join(" ")].filter(Boolean).join(" ");

export function CastPanel({ at }: { at: Cast }) {
  const options = at.action.options ?? [];
  const [times, setTimes] = useState<number[]>(() => options.map(() => 0));
  const applied = useMemo(() => withOptions(at.action, times, { rules: tableRules(), rework: at.rework }), [at.action, at.rework, times]);
  const steps = applied.action.steps, facts = castFacts(applied.action);
  // worked out again (options changed its fields): the action's own costs; else the entry's, with what the options add
  const own = applied.reworked && applied.action.cost?.every(c => c.value !== undefined) ? applied.action.cost.map(c => ({ resource: costResource(c), value: c.value! })) : undefined;
  const costs = own ?? at.costs?.map((c, j) => ({ ...c, value: Math.max(0, c.value + addedCost(applied.extra, { resource: at.action.cost?.[j]?.resource ?? c.resource, of: c.resource }, j === 0)) }));
  const unit = (at.action.cost?.[0] && costResource(at.action.cost[0])) ?? at.costs?.[0]?.resource ?? "";
  const [begun, setBegun] = useState(false);
  const [done, setDone] = useState<number[]>([]);
  const paid = useRef(false);
  // what it takes from the sheet's number columns (ammo, charges), as the options left it
  const spends = useMemo(() => at.spends?.(applied.action) ?? [], [at, applied]);
  const holds = useTable(s => s.system.holds), hold = holdOf(tableRules(), holds, applied.action);
  // what keeps it going goes with every step that puts an effect on (there it can last), all of them kept by the same effect of
  // the caster's (its id is the cast's key); what it takes each turn, with the first of them
  const lasting = (s: ActionStep) => s.do === "effect" || !!s.effect || !!s.critEffect || !!s.with, lasts = steps.some(lasting);
  const open = useRef<number | null>(null);                          // the step whose pop-up is open
  const aiming = useTable(s => !!s.aiming);
  const quiet = !steps.some(s => s.do !== "say") && (!!costs?.length || !!spends.length || !!hold || !steps.length);   // nothing to roll: no pop-up pays for it
  const next = steps.findIndex((_, i) => !done.includes(i));
  const finish = (i: number) => setDone(d => (d.includes(i) ? d : [...d, i]));

  /** Says it, or opens its pop-up; false if it can't be rolled. */
  const run = (i: number): boolean => {
    const s = steps[i]!;
    if (s.do === "say") {
      void say(`${at.label}: ${s.label ?? ""}`.slice(0, LIMITS.chatText), at.secret).catch(err => toast((err as Error).message, "err"));
      finish(i);
      return true;
    }
    if (s.wrong) { toast(`${at.label}: ${wrongText(s.wrong)}`, "err"); return false; }
    const going = table.getState().tokens[at.roller]?.effects?.some(e => e.id === at.key), saves = s.save !== false;
    const costsNow = [...(!paid.current && costs ? costs : []), ...(lasting(s) && !going ? upkeepOf(applied.action) : [])];
    const a = stepAimed(s, applied.action, at.label)!, { system } = table.getState(), picks = actionPicks(system.actions, applied.action, system.turns.list);
    aim({ ...a, ...(Object.keys(picks).length ? { picks } : {}), label: (a.label || (a.way === "save" ? "" : at.label)).slice(0, 90), secret: !!at.secret, roller: at.roller,
      ...(costsNow.length ? { costs: costsNow } : {}), ...(!paid.current && spends.length ? { spend: spends } : {}), ...(saves && facts.resist ? { resist: resistFor(facts.resist) } : {}),
      ...(saves && facts.resisted ? { resisted: facts.resisted } : {}), ...(saves && facts.degrees ? { degrees: facts.degrees } : {}), ...(hold && (lasting(s) || !lasts) ? { hold } : {}), ...(hold && !lasts ? { lasts: actionLasts(tableRules(), applied.action) } : {}), action: at.name ?? "", cast: at.key });
    open.current = i;
    return true;
  };

  /** Nothing to roll: what its cost takes from the caster's token (those who run the table: what it has), as the roll pop-up would. Throws when a player's token hasn't enough. */
  const due = () => {
    const { tokens, role } = table.getState(), tk = tokens[at.roller];
    if (!tk) return [];
    const own = ownResources(tk), all = (costs ?? []).flatMap(c => { const r = own.find(x => x.name.toLowerCase() === c.resource.toLowerCase()); return r && c.value > 0 ? [{ n: c.value, res: r.id, name: r.name }] : []; });
    const pays = costsWithin(all, tk.res), short = pays.findIndex((c, i) => c.n < all[i]!.n), spent = pays.filter(c => c.n);
    if (short >= 0 && !runsTable(role)) throw new Error(t("chat.notEnough", { name: tk.name || "Token", n: pays[short]!.n, res: pays[short]!.name }));
    return spent;
  };
  /** Takes it; returns what the chat says of it. */
  const pay = async (spent: ReturnType<typeof due>): Promise<string> => {
    const tk = table.getState().tokens[at.roller];
    if (!tk || !spent.length) return "";
    const res = { ...tk.res };
    for (const c of spent) { const cur = res[c.res]!; res[c.res] = { ...cur, v: (cur.v ?? cur.m ?? 0) - c.n }; }
    await changeToken(tk.id, { res });
    return spent.map(c => t("chat.spent", { n: c.n, res: c.name })).join(" · ");
  };

  // started: the options taken and its resistance said, the words before the first roll said, that roll's pop-up opened (once)
  const started = useRef(false), took = useRef("");
  const begin = async () => {
    if (started.current) return;
    started.current = true;
    setBegun(true);
    const again = (err: unknown) => { toast((err as Error).message, "err"); started.current = false; setBegun(false); };
    let owed: ReturnType<typeof due> = [];
    if (quiet) { try { owed = due(); } catch (err) { again(err); return; } }
    // used a few times each round, scene or day: one is spent first (none left: it isn't used)
    const uses = at.action.uses;
    if (uses) {
      try { await spendUse(at.roller, at.label, uses.n, uses.per); }
      catch (err) { toast((err as Error).message, "err"); cast(null); return; }
    }
    let spent = "";
    if (quiet) {
      // the sheet first: a table that blocks a use without ammo refuses here, before anything else is paid
      try {
        if (spends.length && !paid.current) { took.current = await spendCells(at.roller, spends); paid.current = true; }
        spent = [await pay(owed), took.current].filter(Boolean).join(" · ");
      }
      catch (err) { again(err); return; }
      paid.current = true;
    }
    const said = [applied.chosen.length && `${t("chat.cast.options")}: ${applied.chosen.join(", ")}`, facts.resist && `${t("gm.actions.resist")} ${resistText(facts.resist)}`, spent].filter(Boolean);
    if (said.length || (quiet && !steps.length)) void say([at.label, said.join(" · ")].filter(Boolean).join(": ").slice(0, LIMITS.chatText), at.secret).catch(() => {});
    if (quiet && hold) await addEffect(at.roller, `⟳ ${at.name ?? at.label}`.slice(0, LIMITS.effectName), actionLasts(tableRules(), applied.action) || null, hold).catch(err => toast((err as Error).message, "err"));
    for (let i = 0; i < steps.length; i++) if (!run(i) || steps[i]!.do !== "say") break;
    if (quiet) cast(null);
  };
  // on opening, unless there are options to tick first
  useEffect(() => {
    if (!options.length && !quiet) void begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening only
  }, []);
  const take = (i: number, n: number) => setTimes(ts => ts.map((x, k) => (k === i ? Math.max(0, Math.min(timesOf(options[i]!), n)) : x)));
  // the area a step drew stays for the next ones; with none left, or the panel closed, it goes (unless a roll keeps it)
  const dropArea = () => {
    const { castArea } = table.getState();
    if (!castArea) return;
    table.setState({ castArea: null });
    if (!castArea.kept) removeDrawing(castArea.id).catch(() => {});
  };
  useEffect(() => dropArea, []);
  // a pop-up closed: its step is done, the cost went with it
  const wasAiming = useRef(false);
  useEffect(() => {
    const closed = wasAiming.current && !aiming;
    wasAiming.current = aiming;
    if (!closed || open.current === null) return;
    const now = open.current;
    finish(now);
    if (steps.every((s, i) => s.do === "say" || i === now || done.includes(i))) dropArea();
    open.current = null;
    paid.current = true;
  }, [aiming]);

  const over = facts.costs.some(c => c.over);
  // a field that only says how much is spent isn't said twice
  const told = (name: string) => spends.length > 0 && !!applied.action.spend?.some(s => s.formula.trim().replace(/^%\{?|\}$/g, "").toLowerCase() === name.toLowerCase());
  const shown = facts.fields.filter(f => !told(f.name));
  return (
    <section className="cast-panel" aria-label={at.label}>
      <div className="cast-panel-bar">
        <img className="cast-panel-icon" src={grimoireIcon} alt="" />
        <strong>{at.label}</strong>{at.action.kind && <small>{at.action.kind}</small>}
        <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("common.close")} onClick={() => cast(null)}>×</button>
      </div>
      {shown.length > 0 && <p className="cast-panel-facts">{shown.map(f => `${f.name}: ${f.value}`).join(" · ")}</p>}
      {facts.costs.length > 0 && (
        <p className={over ? "cast-panel-facts cast-panel-over" : "cast-panel-facts"}>
          {t("gm.actions.cost")}: {facts.costs.map(c => `${c.value ?? "?"} ${c.resource}${c.max !== undefined ? ` (${t("gm.actions.most")}: ${c.max})` : ""}`).join(", ")}
          {over && ` · ${t("chat.cast.over")}`}
        </p>
      )}
      {spends.length > 0 && <p className={spends.some(s => s.had < s.n) ? "cast-panel-facts warn" : "cast-panel-facts"}>{t("chat.spends")}: {spends.map(s => `${s.n} × ${s.name} (${t("chat.spendHas", { n: s.had })})`).join(", ")}</p>}
      {facts.upkeep.length > 0 && <p className="cast-panel-facts">{t("gm.actions.upkeep")}: {facts.upkeep.map(c => `${c.value ?? "?"} ${c.resource}`).join(", ")}</p>}
      {hold && <p className="cast-panel-facts">{t("gm.actions.hold")}: {hold}</p>}
      {facts.resist && <p className="cast-panel-facts">{t("gm.actions.resist")}: {resistText(facts.resist)}{facts.resisted && ` · ${t("gm.actions.resisted")}: ${facts.resisted}`}{facts.degrees?.map(d => ` · ${d.degree}: ${d.effect}`)}</p>}
      {at.action.uses && <p className="cast-panel-facts">{t("gm.actions.uses")}: {at.action.uses.n}/{t(`gm.actions.uses.${at.action.uses.per}`)}</p>}
      {facts.passives.length > 0 && <p className="cast-panel-facts">{t("chat.cast.passives")}: {facts.passives.join(", ")}</p>}
      {options.length > 0 && (
        <ul className="cast-panel-options" aria-label={t("chat.cast.options")}>
          {options.map((o, i) => (
            <li key={o.name} title={[o.text, o.wrong && wrongText(o.wrong)].filter(Boolean).join("\n") || undefined} className={o.wrong ? "json-wrong" : undefined}>
              {timesOf(o) > 1 ? (
                <span className="cast-option-times">
                  <button type="button" className="grey-button btn-compact" disabled={begun || !times[i]} aria-label={`${o.name} −`} onClick={() => take(i, times[i]! - 1)}>−</button>
                  <b>{times[i]}</b>
                  <button type="button" className="grey-button btn-compact" disabled={begun || !!o.wrong || times[i]! >= timesOf(o)} aria-label={`${o.name} +`} onClick={() => take(i, times[i]! + 1)}>+</button>
                </span>
              ) : <input type="checkbox" checked={!!times[i]} disabled={begun || !!o.wrong} aria-label={o.name} onChange={e => take(i, e.target.checked ? 1 : 0)} />}
              <span>{o.name}</span> <small>{optionText(o, unit, t("gm.actions.dc"), t("gm.actions.resisted"), t("gm.actions.perDie"))}</small>
            </li>
          ))}
        </ul>
      )}
      {!begun && <button type="button" className="gold-button btn-compact cast-panel-go" onClick={begin}>{t("chat.cast.go")}</button>}
      <ol className="cast-panel-steps">
        {steps.map((s, i) => (
          <li key={i}>
            <button type="button" className={done.includes(i) ? "cast-step done" : i === next ? "cast-step next" : "cast-step"} onClick={() => (begun ? run(i) : void begin())}
                    title={s.wrong ? wrongText(s.wrong) : undefined}>
              {done.includes(i) ? "✓ " : ""}{t(`gm.actions.do.${s.do}`)} <span>{stepText(s)}{s.save === false && facts.resist ? ` · ${t("gm.actions.noSave").toLowerCase()}` : ""}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
