// HealthForm.tsx — System → Health: the resources damage goes through, in order (SoakForm); what happens to each kind of token when
// the last of them is at or under a formula's number (DeathFaintForm); and damage turned into marks by thresholds (ThresholdsForm).
import { useState } from "react";
import { MATH, TOKEN_KINDS, MARK_LIMITS, cleanMath, type Down, type MarkStep, type TokenKind } from "@criticaltable/shared";
import { SavedInput } from "../../../ui/SavedField";
import { KIND_NAMES } from "../tokens/kinds";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";
import { useTargets } from "./TargetRulesForm";

export function SoakForm() {
  const { tg, set } = useTargets(), resources = useTable(s => s.resources);
  return (
    <div className="target-rules" role="list" aria-label={t("gm.soak")}>
      {tg.soak.map((n, i) => (
        <div key={i} className="target-rule sheet-pick" role="listitem">
          <span>{i + 1}.</span>
          <select className="select-dropdown" aria-label={t("gm.soakResource")} value={n} onChange={e => set({ soak: tg.soak.map((x, j) => (j === i ? e.target.value : x)) })}>
            {!resources.some(x => x.name === n) && <option value={n}>{n}</option>}
            {resources.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
          </select>
          <button type="button" className="grey-button" aria-label={t("common.remove")} onClick={() => set({ soak: tg.soak.filter((_, j) => j !== i) })}>×</button>
        </div>
      ))}
      {tg.soak.length < MARK_LIMITS.soak && resources.some(x => !tg.soak.includes(x.name)) && (
        <button type="button" className="grey-button" onClick={() => set({ soak: [...tg.soak, resources.find(x => !tg.soak.includes(x.name))!.name] })}>+ {t("gm.soakResource")}</button>
      )}
    </div>
  );
}

export function DeathFaintForm() {
  const { tg, set } = useTargets(), last = tg.soak[tg.soak.length - 1];
  const [bad, setBad] = useState<string | null>(null);
  if (!last) return <small className="drawer-hint">{t("gm.downNeedsSoak")}</small>;
  const res = /^[\p{L}\p{N}_]+$/u.test(last) ? `%${last}` : `%{${last}}`;
  const save = (k: TokenKind, d: Down, v: string) => {
    const f = cleanMath(v);
    setBad(f === null ? `${k}.${d}` : null);
    if (f !== null) set({ down: { ...tg.down, [k]: { ...tg.down[k], [d]: f } } });
  };
  const box = (k: TokenKind, d: Down, example: string) => (
    <SavedInput className="session-input-text" maxLength={MATH.text} placeholder={example} aria-invalid={bad === `${k}.${d}`}
                aria-label={`${t(`gm.downAt.${d}`)} (${KIND_NAMES[k].many})`} value={tg.down[k][d]} onSave={v => save(k, d, v)} />
  );
  return (
    <div className="target-rules" role="group" aria-label={t("gm.deathFaint")}>
      {TOKEN_KINDS.map(k => (
        <div key={k} className="target-card">
          <strong>{KIND_NAMES[k].many}</strong>
          <label className="down-line"><span>{t("gm.downAt.faint")}</span>{box(k, "faint", "0")}</label>
          <label className="down-line"><span>{t("gm.downAt.dead")}</span>{box(k, "dead", `-max(10, ${res}.max / 2)`)}</label>
        </div>
      ))}
      {bad && <small className="drawer-hint effect-wrong" role="alert">{t("gm.notFormula")}</small>}
      <small className="drawer-hint">{t("gm.downHint", { res: last, ref: res })}</small>
    </div>
  );
}

export function ThresholdsForm() {
  const { tg, set } = useTargets(), resources = useTable(s => s.resources), marks = tg.marks;
  const mark = (patch: Partial<typeof marks>) => set({ marks: { ...marks, ...patch } });
  const step = (i: number, patch: Partial<MarkStep>) => mark({ steps: marks.steps.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <div className="target-rules" role="list" aria-label={t("gm.thresholds")}>
      <datalist id="threshold-resources">{resources.map(x => <option key={x.id} value={x.name} />)}</datalist>
      {marks.steps.map((x, i) => (
        <div key={i} className="target-rule" role="listitem">
          <span>{t("gm.damageAtLeast")}</span>
          <SavedInput className="session-input-text" list="threshold-resources" aria-label={t("gm.thresholdAt")} placeholder="Major, 10" value={x.at} onSave={v => step(i, { at: v.trim() })} />
          <span>→</span>
          <SavedInput type="number" className="session-input-text target-rule-value" min={0} max={MARK_LIMITS.n} aria-label={t("gm.marksMade")} value={String(x.n)} onSave={v => step(i, { n: Number(v) })} />
          <span>{t("gm.marks")}</span>
          <button type="button" className="grey-button" aria-label={t("common.remove")} onClick={() => mark({ steps: marks.steps.filter((_, j) => j !== i) })}>×</button>
        </div>
      ))}
      {marks.steps.length > 0 && (<>
        <div className="target-rule">
          <span>{t("gm.belowFirst")}</span>
          <SavedInput type="number" className="session-input-text target-rule-value" min={0} max={MARK_LIMITS.n} aria-label={t("gm.belowFirst")} value={String(marks.below)} onSave={v => mark({ below: Number(v) })} />
          <span>{t("gm.marks")}</span>
        </div>
        <div className="target-rule">
          <span>{t("gm.everyOver")}</span>
          <SavedInput type="number" className="session-input-text target-rule-value" min={0} max={MARK_LIMITS.every} aria-label={t("gm.everyOver")} value={String(marks.every)} onSave={v => mark({ every: Number(v) })} />
        </div>
      </>)}
      {marks.steps.length < MARK_LIMITS.steps && (
        <button type="button" className="grey-button" onClick={() => mark({ steps: [...marks.steps, { at: resources[0]?.name ?? "10", n: marks.steps.length + 2 }] })}>+ {t("gm.threshold")}</button>
      )}
    </div>
  );
}
