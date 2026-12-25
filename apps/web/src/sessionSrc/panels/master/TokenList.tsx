// TokenList.tsx — who is on the map: the players' characters, the NPCs and the monsters, with their HP; and what players see of it.
// Or, switched, who is on every map (read-only); a name with a character opens its sheet.
import { useRef, useState } from "react";
import { TOKEN_KINDS, handlesOf, type HpView, type MapToken, type Resource, type Token } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction } from "../../../ui/useAction";
import { lookAtToken } from "../../engine/tokens/tokens";
import { changeToken, chooseMonsterHp, removeTokens } from "../../store/actions";
import { kindHere, openCard, openCharacterSheet, ownSheet, pointAt } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { HideButton } from "../tokens/HideButton";
import { TokenPortrait } from "../tokens/TokenPortrait";
import { KIND_NAMES } from "../tokens/kinds";
import { changedBy } from "./changedBy";
import { HP_VIEW_NAMES } from "./hpViews";
import { t as tr, tn } from "../../../i18n/i18n";

type Where = "here" | "all";
let lastWhere: Where = "here";

export function TokenList() {
  const [where, setWhere] = useState<Where>(lastWhere);
  const choose = (w: Where) => { lastWhere = w; setWhere(w); };
  return (<>
    <nav className="system-tabs token-where" role="tablist" aria-label={tr("gm.tokensWhere")}>
      {(["here", "all"] as const).map(w => (
        <button key={w} type="button" className={w === where ? "system-tab active" : "system-tab"} role="tab" aria-selected={w === where}
                onClick={() => choose(w)}>{tr(w === "here" ? "gm.thisMap" : "gm.allMaps")}</button>
      ))}
    </nav>
    {where === "here" ? <HereList /> : <AllMaps />}
  </>);
}

/** A token's name: a button opening its character's sheet, if it has one. */
function Name({ token: t, text }: { token: MapToken; text: string }) {
  const here = useTable(s => !!s.tokens[t.id]);
  if (!t.character) return <strong>{text}</strong>;
  const character = t.character;
  return <button type="button" className="link-button token-sheet-name" title={tr("sheets.openSheet")}
                 onClick={() => openCharacterSheet(character, undefined, here ? t.id : undefined)}><strong>{text}</strong></button>;
}

/** Every map's tokens, by map and kind; only to look at and open sheets. */
function AllMaps() {
  const maps = useTable(s => s.maps), active = useTable(s => s.activeMap), mine = useTable(s => s.mapId), members = useTable(s => s.members);
  if (!maps.some(m => m.tokens.length)) return <p className="drawer-hint">{tr("gm.noTokensYet")}</p>;
  return (
    <div className="monsters">
      {maps.filter(m => m.tokens.length).map(m => {
        const called = new Map(handlesOf(m.tokens).map(h => [h.id, h.handle]));
        return (
          <section key={m.id} aria-label={m.name} className="token-map">
            <h4 className="drawer-sub">{m.name}{m.id === active ? ` · ${tr("gm.playersAreHere")}` : m.id === mine ? ` · ${tr("gm.youAreHere")}` : ""}</h4>
            {TOKEN_KINDS.map(kind => {
              const these = m.tokens.filter(t => kindHere(t) === kind);
              return these.length > 0 && (
                <ul key={kind} className="turn-list" aria-label={KIND_NAMES[kind].many}>
                  {these.map(t => (
                    <li key={t.id} className={["turn-row", t.hidden && "unseen"].filter(Boolean).join(" ")}>
                      <span className="turn-face"><TokenPortrait token={t} /></span>
                      <div className="turn-what">
                        <Name token={t} text={called.get(t.id) ?? (t.name || tr("common.token"))} />
                        <span className="token-whose">{kind === "pc" ? members.find(x => x.k === t.owner)?.name ?? tr("gm.nobodyHere") : KIND_NAMES[kind].one}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function HereList() {
  const tokens = useTable(s => s.tokens), resources = useTable(s => s.resources), monsterHp = useTable(s => s.monsterHp);
  const members = useTable(s => s.members);                  // whose they are decides
  const { run, notice } = useAction((v: HpView) => chooseMonsterHp(v), err => err.message);
  const all = Object.values(tokens), bar = resources.find(r => r.kind === "bar");
  const called = new Map(handlesOf(all).map(h => [h.id, h.handle]));
  const groups = TOKEN_KINDS.map(kind => ({ kind, these: all.filter(t => kindHere(t) === kind) })).filter(g => g.these.length);

  // selecting: those ticked (one that left the table meanwhile doesn't count)
  const [ticked, setTicked] = useState<ReadonlySet<string> | null>(null), last = useRef<string | null>(null);
  const picked = ticked && all.filter(t => ticked.has(t.id));
  const pick = (ids: string[], on: boolean) => setTicked(was => {
    const next = new Set(was);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  });
  /** With Shift, all from the last one clicked to this one. */
  const click = (id: string, shift: boolean) => {
    const order = groups.flatMap(g => g.these.map(t => t.id)), from = shift && last.current ? order.indexOf(last.current) : -1, to = order.indexOf(id);
    pick(from < 0 ? [id] : order.slice(Math.min(from, to), Math.max(from, to) + 1), !ticked?.has(id));
    last.current = id;
  };
  const stop = () => { setTicked(null); last.current = null; };

  return (
    <div className="monsters">
      <label className="monsters-view">{tr("gm.playersSee")}
        <select className="select-dropdown" aria-label={tr("gm.whatPlayersSeeMonsters")} title={tr("gm.hpMonstersNpcs")} value={monsterHp ?? ""} onChange={e => void run(e.target.value as HpView)}>
          {monsterHp === null && <option value="">…</option>}
          {Object.entries(HP_VIEW_NAMES).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
      </label>
      <InlineNotice notice={notice} />
      {!!all.length && (picked
        ? <div className="token-select on">
            <span title={tr("gm.selectHint")}>{tn("characters.selected", picked.length)}</span>
            <ActionButton className="red-button btn-compact" disabled={!picked.length}
                          confirm={{ question: [tn("gm.removeManyAsk", picked.length), picked.some(ownSheet) && tr("gm.removeManySheets")].filter(Boolean).join(" "), yes: tr("common.remove") }}
                          act={async () => { await removeTokens(picked.map(t => t.id)); stop(); }}>{tr("common.remove")}</ActionButton>
            <button type="button" className="grey-button btn-compact" onClick={stop}>{tr("common.cancel")}</button>
          </div>
        : <div className="token-select"><button type="button" className="grey-button btn-compact" onClick={() => setTicked(new Set())}>{tr("characters.select")}</button></div>)}
      {groups.map(({ kind, these }) => {
        const on = these.filter(t => ticked?.has(t.id)).length;
        return (
          <section key={kind} aria-label={KIND_NAMES[kind].many}>
            <h4 className="drawer-sub">{picked
              ? <label className="token-pick-all">
                  <input type="checkbox" checked={on === these.length} ref={el => { if (el) el.indeterminate = on > 0 && on < these.length; }}
                         onChange={() => pick(these.map(t => t.id), on < these.length)} /> {KIND_NAMES[kind].many} ({these.length})
                </label>
              : KIND_NAMES[kind].many}</h4>
            <ul className="turn-list">
              {these.map(t => (picked ? (
                <li key={t.id} className={["turn-row", "picking", ticked?.has(t.id) && "picked", t.hidden && "unseen", isDown(t, bar) && "down"].filter(Boolean).join(" ")}
                    onMouseEnter={() => pointAt(t.id)} onMouseLeave={() => pointAt(null)} onClick={e => click(t.id, e.shiftKey)}>
                  <input type="checkbox" checked={!!ticked?.has(t.id)} readOnly aria-label={called.get(t.id) ?? tr("common.token")} />
                  <span className="turn-face"><TokenPortrait token={t} /></span>
                  <div className="turn-what">
                    <strong>{called.get(t.id) ?? tr("common.token")}</strong>
                    {kind === "pc" && <span className="token-whose">{members.find(m => m.k === t.owner)?.name ?? tr("gm.nobodyHere")}</span>}
                  </div>
                </li>
              ) : (
                <li key={t.id} className={["turn-row", t.hidden && "unseen", isDown(t, bar) && "down"].filter(Boolean).join(" ")}
                    onMouseEnter={() => pointAt(t.id)} onMouseLeave={() => pointAt(null)}>
                  <button type="button" className="turn-face" title={tr("gm.go")} aria-label={tr("gm.go2", { name: t.name || tr("common.token") })}
                          onClick={() => lookAtToken(t.id)} onDoubleClick={() => openCard(t.id)}><TokenPortrait token={t} /></button>
                  <div className="turn-what">
                    <Name token={t} text={called.get(t.id) ?? tr("common.token")} />
                    {kind === "pc" && <span className="token-whose">{members.find(m => m.k === t.owner)?.name ?? tr("gm.nobodyHere")}</span>}
                  </div>
                  {bar && <Hp token={t} bar={bar} />}
                  <HideButton token={t} eye />
                </li>
              )))}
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
