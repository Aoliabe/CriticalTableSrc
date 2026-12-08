// TokenList.tsx — who is on the map: the players' characters, the NPCs and the monsters, with their HP; and what players see of it.
import { TOKEN_KINDS, handlesOf, type HpView, type Resource, type Token } from "@criticaltable/shared";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { lookAtToken } from "../../engine/tokens/tokens";
import { changeToken, chooseMonsterHp } from "../../store/actions";
import { kindHere, openCard, pointAt } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { HideButton } from "../tokens/HideButton";
import { TokenPortrait } from "../tokens/TokenPortrait";
import { KIND_NAMES } from "../tokens/kinds";
import { changedBy } from "./changedBy";
import { HP_VIEW_NAMES } from "./hpViews";
import { t as tr } from "../../../i18n/i18n";

export function TokenList() {
  const tokens = useTable(s => s.tokens), resources = useTable(s => s.resources), monsterHp = useTable(s => s.monsterHp);
  const members = useTable(s => s.members);                  // whose they are decides
  const { run, notice } = useAction((v: HpView) => chooseMonsterHp(v), err => err.message);
  const all = Object.values(tokens), bar = resources.find(r => r.kind === "bar");
  const called = new Map(handlesOf(all).map(h => [h.id, h.handle]));

  return (
    <div className="monsters">
      <label className="monsters-view">{tr("gm.playersSee")}
        <select className="select-dropdown" aria-label={tr("gm.whatPlayersSeeMonsters")} title={tr("gm.hpMonstersNpcs")} value={monsterHp ?? ""} onChange={e => void run(e.target.value as HpView)}>
          {monsterHp === null && <option value="">…</option>}
          {Object.entries(HP_VIEW_NAMES).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
      </label>
      <InlineNotice notice={notice} />
      {TOKEN_KINDS.map(kind => {
        const these = all.filter(t => kindHere(t) === kind);
        return these.length > 0 && (
          <section key={kind} aria-label={KIND_NAMES[kind].many}>
            <h4 className="drawer-sub">{KIND_NAMES[kind].many}</h4>
            <ul className="turn-list">
              {these.map(t => (
                <li key={t.id} className={["turn-row", t.hidden && "unseen", isDown(t, bar) && "down"].filter(Boolean).join(" ")}
                    onMouseEnter={() => pointAt(t.id)} onMouseLeave={() => pointAt(null)}>
                  <button type="button" className="turn-face" title={tr("gm.go")} aria-label={tr("gm.go2", { name: t.name || tr("common.token") })}
                          onClick={() => lookAtToken(t.id)} onDoubleClick={() => openCard(t.id)}><TokenPortrait token={t} /></button>
                  <div className="turn-what">
                    <strong>{called.get(t.id) ?? tr("common.token")}</strong>
                    {kind === "pc" && <span className="token-whose">{members.find(m => m.k === t.owner)?.name ?? tr("gm.nobodyHere")}</span>}
                  </div>
                  {bar && <Hp token={t} bar={bar} />}
                  <HideButton token={t} eye />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!all.length && <p className="drawer-hint">{tr("gm.noTokensYet")}</p>}
    </div>
  );
}

const isDown = (t: Token, bar?: Resource) => { const r = bar && t.res?.[bar.id]; return !!r && r.v !== null && r.v <= 0 && !!r.m; };

function Hp({ token: t, bar }: { token: Token; bar: Resource }) {
  const r = t.res?.[bar.id] ?? { v: null, m: null }, name = t.name || "token";
  const { run, notice } = useAction((v: number | null, m: number | null) => changeToken(t.id, { res: { ...t.res, [bar.id]: { v, m } } }), err => err.message);
  const text = (n: number | null) => (n === null ? "" : String(n));
  return (
    <span className="monster-hp" style={{ borderColor: bar.color }}>
      <SavedInput className="session-input-text" type="text" inputMode="numeric" placeholder={bar.name} title={tr("gm.barHint", { name: bar.name })} aria-label={tr("gm.barOf", { name: bar.name, name2: name })}
                  value={text(r.v)} onSave={s => { const v = changedBy(s, r); if (v !== undefined) void run(v, r.m); }} />
      <span className="res-sep">/</span>
      <SavedInput className="session-input-text" type="number" min={0} placeholder={tr("common.max")} aria-label={tr("gm.barMaxOf", { name: bar.name, name2: name })}
                  value={text(r.m)} onSave={s => { const m = s.trim() === "" ? null : Math.round(Number(s)); void run(r.v ?? m, m); }} />
      <InlineNotice notice={notice} />
    </span>
  );
}
