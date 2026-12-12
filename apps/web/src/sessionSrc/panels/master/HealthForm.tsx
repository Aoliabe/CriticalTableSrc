// HealthForm.tsx — System → Health: the resources damage goes through, in order (SoakForm); what happens to each kind of token when
// the last of them drops below a number (DeathFaintForm); and damage turned into marks by thresholds (ThresholdsForm).
import { DOWN_WAYS, TOKEN_KINDS, MARK_LIMITS, type DownWay, type MarkStep } from "@criticaltable/shared";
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
  return (
    <div className="target-rules" role="group" aria-label={t("gm.deathFaint")}>
      {!last ? <small className="drawer-hint">{t("gm.downNeedsSoak")}</small> : TOKEN_KINDS.map(k => (
        <div key={k} className="target-rule">
          <span>{KIND_NAMES[k].many}</span>
          <select className="select-dropdown" aria-label={`${t("gm.deathFaint")}: ${KIND_NAMES[k].many}`} value={tg.down[k].does} onChange={e => set({ down: { ...tg.down, [k]: { ...tg.down[k], does: e.target.value as DownWay } } })}>
            {DOWN_WAYS.map(w => <option key={w} value={w}>{t(`gm.down.${w}`)}</option>)}
          </select>
          {tg.down[k].does !== "none" && (<>
            <span>{t("gm.downBelow", { res: last })}</span>
            <SavedInput type="number" className="session-input-text target-rule-value" min={-999} max={9999} aria-label={`${t("gm.downBelow", { res: last })} (${KIND_NAMES[k].many})`} value={String(tg.down[k].below)} onSave={v => set({ down: { ...tg.down, [k]: { ...tg.down[k], below: Number(v) } } })} />
          </>)}
        </div>
      ))}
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
