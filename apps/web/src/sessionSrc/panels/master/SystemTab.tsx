// SystemTab.tsx — the table's own rules (and the files they're kept in, SystemFiles.tsx), as far as its rolls and distances go, and what its tokens track. No game is named: the master sets them.
// One part at a time: basics (files, sheets, map, turns), rolls (dice, attacks and saves, criticals), damage, health, effects, resources.
import {
  CHECK_EXAMPLE, MAIN_DICE, ROLL_WAYS, bestOf, checkRoll, cleanSystem, criticalDamage, critOf, isD20, threats, worstOf,
  SAVES, SAVE_EFFECTS, type SaveEffects, type SaveRule, type Beats, type CritEffect, type PlayerTargets, type TargetRules, type Criticals, type Diagonals, type Measures, type RollWay, type Rolls,
} from "@criticaltable/shared";
import { useState } from "react";
import { SavedInput } from "../../../ui/SavedField";
import { chooseSystem } from "../../store/actions";
import { useLight, useTable } from "../../store/useTable";
import { ResourceEditor } from "../drawer/ResourceEditor";
import { Section } from "../drawer/Section";
import { EffectsSection } from "./EffectsSection";
import { CellDistance } from "./GridTab";
import { SheetStandard } from "./SheetStandard";
import { SystemFiles } from "./SystemFiles";
import { ArmorForm, DamageForm, TokenRulesForm } from "./TargetRulesForm";
import { DeathFaintForm, SoakForm, ThresholdsForm } from "./HealthForm";
import { TurnsSection } from "./TurnsSection";
import { SheetNames } from "./SheetNames";
import { t } from "../../../i18n/i18n";

const EFFECTS: Record<CritEffect, string> = {
  dice: t("gm.moreDice"), all: t("gm.moreDiceMoreBonus"), total: t("gm.totalMultiplied"), most: t("gm.diceMostTheyCan"), none: t("gm.nothingMore"),
};
const WAYS: Record<RollWay, string> = { total: t("gm.totalHigherBetter"), under: t("gm.underNumber"), pool: t("gm.asManyDiceAs") };
const DIAGONAL: Record<Diagonals, string> = { one: t("gm.1Cell"), alternate: t("gm.1CellThen2"), double: t("gm.2Cells"), exact: t("gm.exactDistance") };
const EXAMPLE = "1d8+4";

/** The System tab's parts, one shown at a time; each person's last one is remembered in their browser. */
const SYSTEM_PARTS = ["basics", "rolls", "damage", "health", "effects", "resources"] as const;
type SystemPart = (typeof SYSTEM_PARTS)[number];
const PART_NAMES: Record<SystemPart, string> = {
  basics: "gm.sysBasics", rolls: "common.rolls", damage: "gm.damageSection", health: "gm.sysHealth", effects: "gm.effects", resources: "common.resources",
};
const PART_KEY = "ct-system-part";
function lastPart(): SystemPart {
  try { const v = localStorage.getItem(PART_KEY); return SYSTEM_PARTS.includes(v as SystemPart) ? (v as SystemPart) : "basics"; } catch { return "basics"; }
}

export function SystemTab() {
  const [part, setPart] = useState<SystemPart>(lastPart);
  const choose = (id: SystemPart) => { setPart(id); try { localStorage.setItem(PART_KEY, id); } catch { /* private mode etc. */ } };
  const system = useTable(s => s.system);
  const c = system.criticals, set = (patch: Partial<Criticals>) => chooseSystem({ ...system, criticals: { ...c, ...patch } });
  const check = (name: "sheetThreat" | "sheetTimes" | "confirm" | "missOn1", label: string) => (
    <label className="gp-check"><input type="checkbox" checked={c[name]} onChange={e => set({ [name]: e.target.checked })} /> {label}</label>
  );
  const r = system.rolls, pool = r.way === "pool", [from, to] = threats(r);
  // other dice: their best is the critical, until it's said otherwise
  const roll = (patch: Partial<Rolls>) => { const rolls = { ...r, ...patch }; chooseSystem(cleanSystem({ ...system, rolls, criticals: { ...c, ..."advantage" in patch || "success" in patch ? {} : { threat: bestOf(rolls) } } })); };
  const m = system.measures, measuring = (patch: Partial<Measures>) => chooseSystem({ ...system, measures: { ...m, ...patch } });
  const number = CHECK_EXAMPLE[r.way];
  const tg = system.targets, aiming = (patch: Partial<TargetRules>) => chooseSystem(cleanSystem({ ...system, targets: { ...tg, ...patch } }));
  const resources = useTable(s => s.resources);
  const { times } = critOf(c, { threat: 20, times: 2 }), example = criticalDamage(EXAMPLE, c.effect, times), multiplies = c.effect !== "none";
  const measures = (
    <Section id="system-measuring" title={t("gm.measuring")}>
      <div className="system-form">
        <label className="system-row">{t("gm.unit")} <select className="select-dropdown" aria-label={t("gm.unit")} value={m.unit} onChange={e => measuring({ unit: e.target.value as Measures["unit"] })}>
          <option value="ft">{t("gm.feet")}</option><option value="m">{t("gm.meters")}</option>
        </select></label>
        <label className="system-row">{t("gm.diagonalCountsAs")} <select className="select-dropdown" aria-label={t("gm.diagonalCountsAs")} value={m.diagonals} onChange={e => measuring({ diagonals: e.target.value as Diagonals })}>
          {Object.entries(DIAGONAL).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select></label>
        <CellDistance row />
      </div>
    </Section>
  );
  const light = useLight();
  if (light) return (                                         // a light table: no sheets, rolls on targets or turn economy
    <div className="system">
      <ResourceEditor />
      {measures}
    </div>
  );
  const pane = (id: SystemPart) => ({ className: "system", role: "tabpanel", id: `system-${id}-pane`, hidden: part !== id });
  return (<>
    <nav className="system-tabs" role="tablist" aria-label={t("gm.system")}>
      {SYSTEM_PARTS.map(id => (
        <button key={id} type="button" className={id === part ? "system-tab active" : "system-tab"} role="tab" aria-selected={id === part}
                aria-controls={`system-${id}-pane`} onClick={() => choose(id)}>{t(PART_NAMES[id])}</button>
      ))}
    </nav>
    <div {...pane("basics")}>
      <SystemFiles />
      <SheetStandard />
      {measures}
      <TurnsSection />
    </div>
    <div {...pane("rolls")}>
      <Section id="system-rolls" title={t("common.rolls")}>
        <div className="system-form">
          <div className="system-row">{t("gm.dice")}
            <span>
              {!pool && <SavedInput type="number" className="session-input-text" min={1} max={5} aria-label={t("gm.howManyDice")} value={String(r.count)} onSave={v => roll({ count: Number(v) })} />}
              <select className="select-dropdown" aria-label={t("gm.mainDie")} value={r.die} onChange={e => roll({ die: Number(e.target.value) })}>
                {MAIN_DICE.map(d => <option key={d} value={d}>d{d}</option>)}
              </select>
            </span>
          </div>
          <label>{t("gm.whatCounts")} <select className="select-dropdown" aria-label={t("gm.whatCounts")} value={r.way} onChange={e => roll({ way: e.target.value as RollWay })}>
            {ROLL_WAYS.map(w => <option key={w} value={w}>{WAYS[w]}</option>)}
          </select></label>
          {pool ? (<>
            <label className="system-row">{t("gm.dieSucceedsWith")}
              <span><SavedInput type="number" className="session-input-text" min={2} max={r.die} aria-label={t("gm.dieSucceedsWith")} value={String(r.success)} onSave={v => roll({ success: Number(v) })} /> {r.success < r.die ? t("gm.orMore") : ""}</span>
            </label>
            <label className="gp-check"><input type="checkbox" checked={r.explode} onChange={e => roll({ explode: e.target.checked })} /> {t("gm.diceExplode")}</label>
          </>) : <label className="gp-check"><input type="checkbox" checked={r.advantage} onChange={e => roll({ advantage: e.target.checked })} /> {t("gm.advantageDisadvantage")}</label>}
          <p className="system-example"><span>{r.way === "total" ? `+${number}` : number}</span><i aria-hidden="true" /><strong>{checkRoll(r, number)}</strong></p>
          {r.advantage && !pool && <p className="system-example"><span>adv {r.way === "total" ? `+${number}` : number}</span><i aria-hidden="true" /><strong>{checkRoll(r, number, "adv")}</strong></p>}
        </div>
      </Section>
      <Section id="system-attacks" title={t("gm.attacksSaves")}>
        <div className="system-form">
          <SheetNames title={t("gm.attackFrom")} value={tg.attackFrom} onChange={attackFrom => aiming({ attackFrom })} />
          <label>{t("gm.playersOnTargets")} <select className="select-dropdown" aria-label={t("gm.playersOnTargets")} value={tg.players}
                  onChange={e => aiming({ players: e.target.value as PlayerTargets })}>
            <option value="apply">{t("gm.targetsApply")}</option><option value="approve">{t("gm.targetsApprove")}</option>
          </select></label>
          <label>{t("gm.defense")} <select className="select-dropdown" aria-label={t("gm.defense")} value={tg.defense} onChange={e => aiming({ defense: e.target.value })}>
            <option value="">{t("gm.noDefense")}</option>
            {resources.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
          </select></label>
          {tg.defense && (<>
            <label>{t("gm.hitsAt")} <select className="select-dropdown" aria-label={t("gm.hitsAt")} value={tg.beats} onChange={e => aiming({ beats: e.target.value as Beats })}>
              <option value="ge">{t("gm.beatsGe")}</option><option value="gt">{t("gm.beatsGt")}</option>
            </select></label>
            <label className="system-row">{t("gm.critMargin")}
              <span><SavedInput type="number" className="session-input-text" min={0} max={99} aria-label={t("gm.critMargin")} value={String(tg.margin)} onSave={v => aiming({ margin: Number(v) })} /></span>
            </label>
          </>)}
          <SheetNames title={t("gm.saveFrom")} value={tg.saveFrom} onChange={saveFrom => aiming({ saveFrom })} />
          <label>{t("gm.saveLeaves")} <select className="select-dropdown" aria-label={t("gm.saveLeaves")} value={tg.save} onChange={e => aiming({ save: e.target.value as SaveRule })}>
            {SAVES.map(x => <option key={x} value={x}>{t(`gm.save.${x}`)}</option>)}
          </select></label>
          <label>{t("gm.saveEffects")} <select className="select-dropdown" aria-label={t("gm.saveEffects")} value={tg.saveEffects} onChange={e => aiming({ saveEffects: e.target.value as SaveEffects })}>
            {SAVE_EFFECTS.map(x => <option key={x} value={x}>{t(`gm.saveEffects.${x}`)}</option>)}
          </select></label>
        </div>
      </Section>
      {!pool && <Section id="system-criticals" title={t("gm.criticals")}>
        <div className="system-form">
          <label className="system-row">{r.count > 1 ? t("gm.diceShow") : t("gm.dShows", { die: r.die })}
            <span><SavedInput type="number" className="session-input-text" min={from} max={to} aria-label={t("gm.criticalFrom")} value={String(c.threat)} onSave={v => set({ threat: Number(v) })} /> {c.threat === bestOf(r) ? "" : r.way === "under" ? t("gm.orLess") : t("gm.orMore")}</span>
          </label>
          {isD20(r) && check("sheetThreat", t("gm.whatSheetSays19"))}
          <label>{t("gm.damage")} <select className="select-dropdown" aria-label={t("gm.damageCritical")} value={c.effect} onChange={e => set({ effect: e.target.value as CritEffect })}>
            {Object.entries(EFFECTS).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select></label>
          {multiplies && (
            <>
              <label className="system-row">{t("gm.times")}
                <span><SavedInput type="number" className="session-input-text" min={2} max={10} aria-label={t("gm.times")} value={String(c.times)} onSave={v => set({ times: Number(v) })} /></span>
              </label>
              {check("sheetTimes", t("gm.whatSheetSaysX3"))}
            </>
          )}
          <p className="system-example"><span>{EXAMPLE}</span><i aria-hidden="true" /><strong>{example.times > 1 ? `(${example.roll}) × ${example.times}` : example.roll}</strong></p>
          {check("confirm", t("gm.rolledAgainConfirm"))}
          {check("missOn1", t("gm.naturalMisses", { n: worstOf(r) }))}
        </div>
      </Section>}
    </div>
    <div {...pane("damage")}>
      <Section id="system-damage" title={t("gm.damageSection")}><DamageForm /></Section>
      <Section id="system-token-rules" title={t("gm.tokenRules")}><TokenRulesForm /></Section>
      <Section id="system-armor" title={t("gm.armor")}><ArmorForm /></Section>
    </div>
    <div {...pane("health")}>
      <Section id="system-soak" title={t("gm.soak")}><SoakForm /></Section>
      <Section id="system-down" title={t("gm.deathFaint")}><DeathFaintForm /></Section>
      <Section id="system-thresholds" title={t("gm.thresholds")}><ThresholdsForm /></Section>
    </div>
    <div {...pane("effects")}><EffectsSection /></div>
    <div {...pane("resources")}><ResourceEditor /></div>
  </>);
}
