// BestiaryTab.tsx — the master's Bestiary: the monsters of the system's file, or of another. Say how many of each and place them.
// Those chosen come first, then those in the scene, those that share keywords with them, and the rest.
import { useEffect, useMemo, useState } from "react";
import { cleanSystem, findMonsters, orderMonsters, type Character, type Monster } from "@criticaltable/shared";
import monsterIcon from "../../../../assets/monsterIconV2.png";
import { linkPicture, linkedBestiary, ownBestiary, whereIs } from "../../../shared/bestiaryFile";
import { toast } from "../../../shared/notice";
import { ActionButton } from "../../../ui/ActionButton";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { useLoad } from "../../../ui/useLoad";
import { useAction } from "../../../ui/useAction";
import { InlineNotice } from "../../../ui/InlineNotice";
import { chooseSystem } from "../../store/actions";
import { table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { MAX_COPIES } from "../tokens/NewToken";
import { myCharacters } from "../tokens/myCharacters";
import { monstersHere, openBestiary, placeMonsters } from "./placing";
import { t, tn } from "../../../i18n/i18n";

const ROWS = 60;
type Counts = Record<string, number>;

export function BestiaryTab() {
  const link = useTable(s => s.system.bestiary), own = useTable(s => s.system.bestiaryFile), asset = own?.asset;
  const { data, error, setData } = useLoad(async () => ({ of: `${asset ?? link}`, bestiary: await openBestiary({ bestiary: link, bestiaryFile: own }) }), [link, asset]);
  const [changing, setChanging] = useState(false);
  const loading = !error && data?.of !== `${asset ?? link}`, bestiary = loading || error ? null : data!.bestiary;
  const again = async () => setData({ of: `${asset ?? link}`, bestiary: await openBestiary({ bestiary: link, bestiaryFile: own }, true) });
  return (
    <div className="bestiary">
      <div className="bestiary-head">
        <strong>{bestiary?.name || own?.title || t("gm.bestiary")}</strong>
        {(link || own) && <ActionButton className="grey-button btn-compact" title={t("bestiary.againHint")} act={again}>{t("bestiary.again")}</ActionButton>}
        <button type="button" className="grey-button btn-compact" aria-expanded={changing} onClick={() => setChanging(!changing)}>{t("bestiary.another")}</button>
      </div>
      {changing && <Another done={() => setChanging(false)} />}
      {error ? <p className="drawer-hint bestiary-error" role="alert">{error.message}</p>
        : loading ? <p className="drawer-hint">{t("common.loading")}</p>
        : bestiary ? <MonsterList key={data!.of} monsters={bestiary.monsters} />
        : <p className="drawer-hint">{t("bestiary.none")}</p>}
    </div>
  );
}

/** Another bestiary for this table: a link's, or a file of the library. */
function Another({ done }: { done: () => void }) {
  const pick = async (id: number) => {
    const at = await whereIs(id), { system } = table.getState();
    if ("link" in at) await linkedBestiary(at.link, true); else await ownBestiary(at.asset, at.title);     // it says so when it isn't one
    const { bestiary: _link, bestiaryFile: _file, ...rest } = system;
    await chooseSystem(cleanSystem("link" in at ? { ...rest, bestiary: at.link } : { ...rest, ...(system.bestiary ? { bestiary: system.bestiary } : {}), bestiaryFile: at }));
    done();
  };
  const linked = useTable(s => s.system.bestiaryFile && s.system.bestiary);
  return (
    <div className="bestiary-another">
      <LibraryRow kinds={["json"]} onPick={pick} />
      {linked && <ActionButton className="grey-button btn-compact" act={async () => {
        const { bestiaryFile: _file, ...rest } = table.getState().system;
        await chooseSystem(cleanSystem(rest));
        done();
      }}>{t("bestiary.systems")}</ActionButton>}
      <a className="drawer-hint" href="/bestiary-workshop.html" target="_blank" rel="noopener">{t("bestiary.makeOne")}</a>
    </div>
  );
}

function MonsterList({ monsters }: { monsters: Monster[] }) {
  const [counts, setCounts] = useState<Counts>({}), [settled, setSettled] = useState<Counts>({});     // `settled`: those the order knows of
  const [query, setQuery] = useState(""), [shown, setShown] = useState(ROWS), [hidden, setHidden] = useState(false);
  const [characters, setCharacters] = useState<Character[]>([]);
  const tokens = useTable(s => s.tokens);
  const who = Object.values(tokens).map(x => `${x.character ?? ""}:${x.name}`).sort().join("|");
  useEffect(() => { void myCharacters().then(setCharacters); }, [who]);
  const here = useMemo(() => monstersHere(monsters, Object.values(table.getState().tokens), characters), [monsters, who, characters]);
  const ordered = useMemo(() => orderMonsters(monsters, new Set(Object.keys(settled)), here), [monsters, settled, here]);
  const found = useMemo(() => findMonsters(ordered, query), [ordered, query]);
  const total = Object.values(counts).reduce((a, n) => a + n, 0);
  /** Rows move only when the pointer isn't on them. */
  const settle = () => setSettled(counts);
  const set = (name: string, n: number) => setCounts(was => {
    const { [name]: old = 0, ...rest } = was, room = MAX_COPIES - Object.values(rest).reduce((a, x) => a + x, 0), next = Math.max(0, Math.min(room, Math.floor(n) || 0));
    return next === old ? was : next ? { ...rest, [name]: next } : rest;
  });

  const { run, busy, notice } = useAction(async () => {
    const picks = monsters.filter(m => counts[m.name]).map(monster => ({ monster, n: counts[monster.name]! }));
    const file = await openBestiary(table.getState().system);
    if (!file) return;
    const missing = await placeMonsters(picks, file, hidden, m => {
      const less = (was: Counts) => { const { [m.name]: n = 0, ...rest } = was; return n > 1 ? { ...rest, [m.name]: n - 1 } : rest; };
      setCounts(less);
      setSettled(less);
    });
    toast(tn(hidden ? "bestiary.placedHidden" : "bestiary.placed", total), "ok", 3000);
    if (missing.length) return { kind: "info", ms: 10000, text: t("bestiary.noPicture", { names: missing.join(", ") }) };
  }, err => err.message);

  return (
    <>
      <div className="bestiary-bar">
        <input type="search" className="session-input-text" placeholder={t("bestiary.search")} aria-label={t("bestiary.search")} value={query}
               onChange={e => { setQuery(e.target.value); setShown(ROWS); settle(); }} />
        <div className="bestiary-place">
          <button type="button" className="gold-button" disabled={!total || busy} onClick={() => void run()}>{total ? tn("bestiary.add", total) : t("bestiary.addNone")}</button>
          {!!total && !busy && <button type="button" className="grey-button" onClick={() => { setCounts({}); setSettled({}); }}>{t("common.clear")}</button>}
          <label className="char-visible"><input type="checkbox" checked={hidden} onChange={e => setHidden(e.target.checked)} /> {t("bestiary.hidden")}</label>
        </div>
        <InlineNotice notice={notice} />
      </div>
      {!found.length && <p className="drawer-hint">{t("bestiary.notFound")}</p>}
      <ul className="turn-list bestiary-list" onPointerLeave={e => { if (e.pointerType === "mouse") settle(); }}>
        {found.slice(0, shown).map(m => (
          <li key={m.name} className={counts[m.name] ? "turn-row picked" : "turn-row"}>
            <MonsterFace token={m.token} />
            <div className="turn-what">
              <strong>{m.name}</strong>
              <span className="token-whose" title={m.keywords.join(", ")}>{here.has(m.name) && <b>{t("bestiary.here")} · </b>}{m.keywords.join(", ")}</span>
            </div>
            <span className="bestiary-count">
              <button type="button" className="grey-button btn-compact" aria-label={t("bestiary.less", { name: m.name })} disabled={!counts[m.name] || busy} onClick={() => set(m.name, (counts[m.name] ?? 0) - 1)}>−</button>
              <input type="number" className="session-input-text" min={0} max={MAX_COPIES} aria-label={t("bestiary.howMany", { name: m.name })} disabled={busy}
                     value={counts[m.name] ?? 0} onFocus={e => e.target.select()} onChange={e => set(m.name, Number(e.target.value))} />
              <button type="button" className="grey-button btn-compact" aria-label={t("bestiary.more", { name: m.name })} disabled={total >= MAX_COPIES || busy} onClick={() => set(m.name, (counts[m.name] ?? 0) + 1)}>+</button>
            </span>
          </li>
        ))}
      </ul>
      {found.length > shown && <button type="button" className="grey-button" onClick={() => setShown(shown + ROWS)}>{t("bestiary.showMore", { n: found.length - shown })}</button>}
    </>
  );
}

function MonsterFace({ token }: { token?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="turn-face bestiary-face">
      {token && !failed ? <img src={linkPicture(token)} alt="" loading="lazy" onError={() => setFailed(true)} /> : <img className="none" src={monsterIcon} alt="" />}
    </span>
  );
}
