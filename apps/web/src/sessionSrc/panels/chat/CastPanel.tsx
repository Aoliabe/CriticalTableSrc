// CastPanel.tsx — a sheet entry's action, cast by a token: what it is (its fields, its cost against the limit, its resistance) and
// its steps in order. A rolled step opens the chat's roll pop-up (TargetRoll) with its dice, this token rolling; words are said in
// the chat. On opening, the words before the first roll are said and that roll's pop-up opens; once a pop-up closes, the next step
// is offered. The cost goes with the first pop-up (spent there, or changed there).
import { useEffect, useRef, useState } from "react";
import { LIMITS } from "@criticaltable/shared";
import grimoireIcon from "../../../../assets/grimoireIcon.png";
import { actionPicks, castFacts, stepAim, type ActionStep } from "../../../shared/sheet/action";
import { toast } from "../../../shared/notice";
import { wrongText } from "../../../ui/sheets/JsonSheetForm";
import { say } from "../../store/actions";
import { aim, cast, table, type Cast } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

/** "Reflexos CD 15, metade": the resistance as the chat says it. */
export const resistText = (r: NonNullable<ReturnType<typeof castFacts>["resist"]>) =>
  `${r.save}${r.dc ? ` ${t("gm.actions.dc")} ${r.dc}` : ""}${r.onSuccess ? `, ${t(`gm.actions.onSuccess.${r.onSuccess}`)}` : ""}`;

const stepText = (s: ActionStep) => s.do === "say" ? s.label ?? ""
  : [s.hit && `${s.hit} →`, s.dice ? `${s.dice}${s.boost ?? ""}` : s.formula, s.label].filter(Boolean).join(" ");

export function CastPanel({ at }: { at: Cast }) {
  const steps = at.action.steps, facts = castFacts(at.action);
  const [done, setDone] = useState<number[]>([]);
  const paid = useRef(!at.costs?.length);
  const open = useRef<number | null>(null);                          // the step whose pop-up is open
  const aiming = useTable(s => !!s.aiming);
  const next = steps.findIndex((_, i) => !done.includes(i));
  const finish = (i: number) => setDone(d => (d.includes(i) ? d : [...d, i]));

  /** Says it, or opens its pop-up; false if it can't be rolled. */
  const run = (i: number): boolean => {
    const s = steps[i]!;
    if (s.do === "say") {
      void say(`${at.label}: ${s.label ?? ""}`.slice(0, LIMITS.chatText)).catch(err => toast((err as Error).message, "err"));
      finish(i);
      return true;
    }
    if (s.wrong) { toast(`${at.label}: ${wrongText(s.wrong)}`, "err"); return false; }
    const a = stepAim(s)!, { system } = table.getState(), picks = actionPicks(system.actions, at.action, system.turns.list);
    aim({ ...a, ...(Object.keys(picks).length ? { picks } : {}), label: (a.label || (a.way === "save" ? "" : at.label)).slice(0, 90), secret: false, roller: at.roller,
      ...(!paid.current && at.costs ? { costs: at.costs } : {}) });
    open.current = i;
    return true;
  };

  // on opening: its resistance and the words before the first roll said, that roll's pop-up opened (once, even when mounted twice)
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (facts.resist) void say(`${at.label}: ${t("gm.actions.resist")} ${resistText(facts.resist)}`.slice(0, LIMITS.chatText)).catch(() => {});
    for (let i = 0; i < steps.length; i++) if (!run(i) || steps[i]!.do !== "say") break;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening only
  }, []);
  // a pop-up closed: its step is done, the cost went with it
  const wasAiming = useRef(false);
  useEffect(() => {
    const closed = wasAiming.current && !aiming;
    wasAiming.current = aiming;
    if (!closed || open.current === null) return;
    finish(open.current);
    open.current = null;
    paid.current = true;
  }, [aiming]);

  const over = facts.costs.some(c => c.over);
  return (
    <section className="cast-panel" aria-label={at.label}>
      <div className="cast-panel-bar">
        <img className="cast-panel-icon" src={grimoireIcon} alt="" />
        <strong>{at.label}</strong>{at.action.kind && <small>{at.action.kind}</small>}
        <button type="button" className="drawer-close" title={t("common.close")} aria-label={t("common.close")} onClick={() => cast(null)}>×</button>
      </div>
      {facts.fields.length > 0 && <p className="cast-panel-facts">{facts.fields.map(f => `${f.name}: ${f.value}`).join(" · ")}</p>}
      {facts.costs.length > 0 && (
        <p className={over ? "cast-panel-facts cast-panel-over" : "cast-panel-facts"}>
          {t("gm.actions.cost")}: {facts.costs.map(c => `${c.value ?? "?"} ${c.resource}${c.max !== undefined ? ` (${t("gm.actions.most")}: ${c.max})` : ""}`).join(", ")}
          {over && ` · ${t("chat.cast.over")}`}
        </p>
      )}
      {facts.resist && <p className="cast-panel-facts">{t("gm.actions.resist")}: {resistText(facts.resist)}</p>}
      {facts.passives.length > 0 && <p className="cast-panel-facts">{t("chat.cast.passives")}: {facts.passives.join(", ")}</p>}
      <ol className="cast-panel-steps">
        {steps.map((s, i) => (
          <li key={i}>
            <button type="button" className={done.includes(i) ? "cast-step done" : i === next ? "cast-step next" : "cast-step"} onClick={() => run(i)}
                    title={s.wrong ? wrongText(s.wrong) : undefined}>
              {done.includes(i) ? "✓ " : ""}{t(`gm.actions.do.${s.do}`)} <span>{stepText(s)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
