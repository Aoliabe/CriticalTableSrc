// MonsterEffects.tsx — the effects a monster comes with: some of its system's, and what their parameters are told. They go on its token
// as it enters a scene.
import { BESTIARY, EFFECT_PARAMS, type EffectParam, type MonsterEffect, type TableEffect } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { IconButton } from "../ui/IconButton";
import deleteIcon from "../../assets/deleteIcon.png";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** `made`: the system's effects, when there's a system. */
export function MonsterEffects({ effects, made, set }: { effects: MonsterEffect[]; made: TableEffect[]; set: (e: MonsterEffect[]) => void }) {
  const t = useT();
  const change = (i: number, e: MonsterEffect) => set(effects.map((x, j) => (j === i ? e : x)));
  const free = made.filter(m => !effects.some(e => same(e.name, m.name)));      // a token has one of a name
  return (
    <fieldset className="monster-effects">
      <legend title={t("bestiaryShop.effectsHint")}>{t("bestiaryShop.effects")}</legend>
      {effects.map((e, i) => {
        const told = e.params ?? {}, own = made.find(m => same(m.name, e.name));
        const params: EffectParam[] = own?.params ?? Object.entries(told).map(([name, v]) => (typeof v === "string" ? { name, text: "" } : { name }));
        const key = (p: EffectParam) => Object.keys(told).find(k => same(k, p.name)) ?? p.name;
        const tell = (p: EffectParam, v: string) => {
          const { [key(p)]: _, ...rest } = told;
          const next = v === "" ? rest : { ...rest, [key(p)]: p.text === undefined ? Number(v) : v };
          const { params: __, ...bare } = e;
          change(i, Object.keys(next).length ? { ...bare, params: next } : bare);
        };
        return (
          <div key={e.name} className="monster-effect">
            <b>{e.name}</b>
            {params.map(p => (
              <label key={p.name} className="effect-param">{p.name}
                <input className="session-input-text" type={p.text === undefined ? "number" : "text"} maxLength={EFFECT_PARAMS.text} value={told[key(p)] ?? ""}
                       placeholder={String(p.text ?? p.default ?? "")} onChange={x => tell(p, x.target.value)} />
              </label>
            ))}
            <label className="monster-effect-shown">
              <input type="checkbox" checked={!!e.shown} onChange={x => { const { shown: _, ...rest } = e; change(i, x.target.checked ? { ...rest, shown: true } : rest); }} /> {t("bestiaryShop.effectShown")}
            </label>
            <IconButton icon={deleteIcon} title={t("common.remove")} onClick={() => set(effects.filter((_, j) => j !== i))} />
          </div>
        );
      })}
      {free.length > 0 && effects.length < BESTIARY.effects && (
        <select className="select-dropdown" value="" aria-label={t("adventure.addEffect")} onChange={x => set([...effects, { name: x.target.value }])}>
          <option value="">{t("adventure.addEffect")}</option>
          {free.map(m => <option key={m.name}>{m.name}</option>)}
        </select>
      )}
    </fieldset>
  );
}
