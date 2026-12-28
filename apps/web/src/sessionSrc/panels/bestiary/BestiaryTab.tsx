// BestiaryTab.tsx — the master's Bestiary: the monsters of the table's bestiaries (System -> Sheets says which), all in one list.
// Say how many of each and place them.
// Those chosen come first, then those in the scene, those that share keywords with them, and the rest.
import { useEffect, useMemo, useState } from "react";
import { bestiariesOf, bestiaryKey, findMonsters, orderMonsters, type Character } from "@criticaltable/shared";
import monsterIcon from "../../../../assets/monsterIconV2.png";
import { linkPicture, otherSystem } from "../../../shared/bestiaryFile";
import { titleOfLink } from "../../../shared/library";
import { toast } from "../../../shared/notice";
import { ActionButton } from "../../../ui/ActionButton";
import { useAction } from "../../../ui/useAction";
import { InlineNotice } from "../../../ui/InlineNotice";
import { openMasterTab, table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { MAX_COPIES } from "../tokens/NewToken";
import { myCharacters } from "../tokens/myCharacters";
import { monstersHere, monstersOf, openBestiary, placeMonsters, repeated, type Found, type Opened } from "./placing";
import { t, tn } from "../../../i18n/i18n";

const ROWS = 60;
type Counts = Record<string, number>;

/** The table's bestiaries as they come in: `null` still on its way, an Error when it couldn't be read. */
function useBestiaries() {
  const list = useTable(s => s.system.bestiaries), own = useTable(s => s.system.ownBestiaries);
  const from = useMemo(() => bestiariesOf({ bestiaries: list, ownBestiaries: own }), [JSON.stringify([list, own])]);
  const [got, setGot] = useState<Record<string, Opened | Error>>({});
  const read = (fresh: boolean) => Promise.all(from.map(async b => {
    const r = await openBestiary(b, fresh).then((file): Opened => ({ from: b, file }), err => err as Error);
    setGot(was => ({ ...was, [bestiaryKey(b)]: r }));
    return r;
  }));
  useEffect(() => { void read(false); }, [from]);
  const opened = useMemo(() => from.flatMap(b => { const r = got[bestiaryKey(b)]; return r && !(r instanceof Error) ? [r] : []; }), [from, got]);
  return { opened, from: from.map(b => ({ key: bestiaryKey(b), title: "link" in b ? titleOfLink(b.link) : b.title, got: got[bestiaryKey(b)] ?? null })), again: () => read(true) };
}

export function BestiaryTab() {
  const { from, opened, again } = useBestiaries(), system = useTable(s => s.system.name);
  const [only, setOnly] = useState("");
  const monsters = useMemo(() => monstersOf(opened), [opened]);
  const chosen = from.some(b => b.key === only) ? only : "";
  return (
    <div className="bestiary">
      <div className="bestiary-head">
        {from.length > 1 ? (
          <select className="select-dropdown" aria-label={t("bestiary.which")} value={chosen} onChange={e => setOnly(e.target.value)}>
            <option value="">{t("bestiary.all")}</option>
            {from.map(b => <option key={b.key} value={b.key}>{(b.got && "file" in b.got && b.got.file.name) || b.title}</option>)}
          </select>
        ) : <strong>{opened[0]?.file.name || from[0]?.title || t("gm.bestiary")}</strong>}
        {from.length > 0 && <ActionButton className="grey-button btn-compact" title={t("bestiary.againHint")} act={async () => { await again(); }}>{t("bestiary.again")}</ActionButton>}
        <button type="button" className="grey-button btn-compact" title={t("bestiary.filesHint")}
                onClick={() => { table.setState({ systemAsked: "sheets" }); openMasterTab("system"); }}>{t("bestiary.files")}</button>
      </div>
      {from.map(b => (b.got instanceof Error ? <p key={b.key} className="drawer-hint bestiary-error" role="alert">{from.length > 1 && `${b.title}: `}{b.got.message}</p>
        : b.got && otherSystem(b.got.file, system) ? <p key={b.key} className="drawer-hint">{t("bestiary.madeFor", { name: b.got.file.name || b.title, system: b.got.file.system })}</p> : null))}
      {!from.length ? <p className="drawer-hint">{t("bestiary.none")}</p>
        : !opened.length ? from.some(b => !b.got) && <p className="drawer-hint">{t("common.loading")}</p>
        : <MonsterList monsters={monsters} only={chosen} />}
    </div>
  );
}

/** `only`: the bestiary to show, by key; the numbers chosen in the others stay. */
function MonsterList({ monsters, only }: { monsters: Found[]; only: string }) {
  const [counts, setCounts] = useState<Counts>({}), [settled, setSettled] = useState<Counts>({});     // `settled`: those the order knows of
  const [query, setQuery] = useState(""), [shown, setShown] = useState(ROWS), [hidden, setHidden] = useState(false);
  const [characters, setCharacters] = useState<Character[]>([]);
  const tokens = useTable(s => s.tokens);
  const who = Object.values(tokens).map(x => `${x.character ?? ""}:${x.name}`).sort().join("|");
  useEffect(() => { void myCharacters().then(setCharacters); }, [who]);
  const here = useMemo(() => monstersHere(monsters, Object.values(table.getState().tokens), characters), [monsters, who, characters]);
  const ordered = useMemo(() => orderMonsters(monsters, new Set(Object.keys(settled)), here), [monsters, settled, here]);
  const found = useMemo(() => findMonsters(only ? ordered.filter(m => bestiaryKey(m.at.from) === only) : ordered, query), [ordered, query, only]);
  const twice = useMemo(() => repeated(monsters), [monsters]);
  const picks = monsters.filter(m => counts[m.key]).map(monster => ({ monster, n: counts[monster.key]! })), total = picks.reduce((a, p) => a + p.n, 0);     // one gone from its file counts no more
  /** Rows move only when the pointer isn't on them. */
  const settle = () => setSettled(counts);
  const set = (key: string, n: number) => setCounts(was => {
    const { [key]: old = 0, ...rest } = was, room = MAX_COPIES - Object.values(rest).reduce((a, x) => a + x, 0), next = Math.max(0, Math.min(room, Math.floor(n) || 0));
    return next === old ? was : next ? { ...rest, [key]: next } : rest;
  });

  const { run, busy, notice } = useAction(async () => {
    const missing = await placeMonsters(picks, hidden, m => {
      const less = (was: Counts) => { const { [m.key]: n = 0, ...rest } = was; return n > 1 ? { ...rest, [m.key]: n - 1 } : rest; };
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
          <li key={m.key} className={counts[m.key] ? "turn-row picked" : "turn-row"}>
            <MonsterFace token={m.token} />
            <div className="turn-what">
              <strong>{m.name}{!only && twice.has(m.name.toLowerCase()) && <small className="bestiary-of"> {m.at.file.name}</small>}</strong>
              <span className="token-whose" title={m.keywords.join(", ")}>{here.has(m.key) && <b>{t("bestiary.here")} · </b>}{m.keywords.join(", ")}</span>
            </div>
            <span className="bestiary-count">
              <button type="button" className="grey-button btn-compact" aria-label={t("bestiary.less", { name: m.name })} disabled={!counts[m.key] || busy} onClick={() => set(m.key, (counts[m.key] ?? 0) - 1)}>−</button>
              <input type="number" className="session-input-text" min={0} max={MAX_COPIES} aria-label={t("bestiary.howMany", { name: m.name })} disabled={busy}
                     value={counts[m.key] ?? 0} onFocus={e => e.target.select()} onChange={e => set(m.key, Number(e.target.value))} />
              <button type="button" className="grey-button btn-compact" aria-label={t("bestiary.more", { name: m.name })} disabled={total >= MAX_COPIES || busy} onClick={() => set(m.key, (counts[m.key] ?? 0) + 1)}>+</button>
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
