// CharactersPanel.tsx — your characters live with you and go to any table (Level 1): a name, a picture and sheet files.
// The tab shows them all (and deletes several at once: Select); a character's own page is profile.html#characters/12.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LIMITS, type Character, type CharacterSystem } from "@criticaltable/shared";
import { tn, useT } from "../../i18n/i18n";
import bookmarkIcon from "../../../assets/bookmarkIcon.png";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { useHash } from "../../ui/useHash";
import { useLoad } from "../../ui/useLoad";
import { toast } from "../../shared/notice";
import { SystemSelect, addSheet, useGame } from "./CharacterGame";
import { CharacterPage } from "./CharacterPage";
import { ChangeablePortrait, Portrait, portraitPatch, type Pictured } from "../../ui/files/Portrait";

type Order = "played" | "name";
const byName = (a: Character, b: Character) => a.name.localeCompare(b.name, undefined, { numeric: true });
const when = (c: Character) => (c.played ? Date.parse(c.played) : 0);
/** Favourites first; those never played go last, by name. */
const inOrder = (list: Character[], by: Order) =>
  [...list].sort((a, b) => Number(b.favorite) - Number(a.favorite) || (by === "played" ? when(b) - when(a) : 0) || byName(a, b));

const go = (id: number | null) => { location.hash = id ? `characters/${id}` : "characters"; };

export function CharactersPanel() {
  const t = useT();
  const { data, setData, error } = useLoad(async () => (await api.get<{ characters: Character[] }>("/api/characters")).characters, []);
  const open = Number(/^characters\/(\d+)$/.exec(useHash())?.[1]);
  const c = data?.find(x => x.id === open), one = !!c;
  // back from a character, the list is where it was (the page scrolls inside <body>)
  const [fresh, setFresh] = useState<number | null>(null);                     // just made: its sheet opens to be written, once
  const at = useRef(0), wasOne = useRef(false);
  useLayoutEffect(() => {
    if (one !== wasOne.current) document.body.scrollTop = one ? 0 : at.current;
    if (wasOne.current && !one) setFresh(null);
    wasOne.current = one;
  }, [one]);
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);      // selecting: those ticked
  const [order, setOrder] = useState<Order>("played");
  if (error) return <Panel><p className="drawer-hint">{error.message}</p></Panel>;
  if (!data) return <Panel />;

  if (c) return (
    <Panel>
      <CharacterPage key={c.id} character={c} fresh={fresh === c.id} onBack={() => go(null)}
                     changed={n => setData(list => list!.map(x => (x.id === n.id ? n : x)))}
                     removed={() => { setData(list => list!.filter(x => x.id !== c.id)); go(null); }} />
    </Panel>
  );
  const own = data.filter(x => !x.forToken);                  // a monster's goes with its token
  return (
    <Panel>
      <div className="char-head">
        <h2>{t("characters.mine")}</h2>
      </div>
      {/* straight to its page, its sheet open */}
      <NewCharacter created={n => { setFresh(n.id); setData(list => [...list!, n]); go(n.id); }} />
      {!!own.length && <Selecting characters={own} picked={picked} pick={setPicked} removed={id => setData(list => list!.filter(x => x.id !== id))} />}
      {own.length > 1 && (
        <select className="select-dropdown char-order" aria-label={t("assets.orderBy")} title={t("assets.orderBy")} value={order} onChange={e => setOrder(e.target.value as Order)}>
          <option value="played">{t("characters.lastPlayed")}</option>
          <option value="name">{t("assets.order.name")}</option>
        </select>
      )}
      <div className="char-grid">
        {!own.length && <p className="empty-tab-msg">{t("characters.none")}</p>}
        {inOrder(own, order).map(x =>
          <Tile key={x.id} character={x} picked={picked ? picked.has(x.id) : undefined} changed={n => setData(list => list!.map(y => (y.id === n.id ? n : y)))}
                onClick={() => {
                  if (!picked) { at.current = document.body.scrollTop; return go(x.id); }
                  const next = new Set(picked);
                  if (!next.delete(x.id)) next.add(x.id);
                  setPicked(next);
                }} />)}
      </div>
    </Panel>
  );
}

const Panel = ({ children }: { children?: ReactNode }) => <div id="charactersPanel" className="profile-wrapper">{children}</div>;

function NewCharacter({ created }: { created: (c: Character) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null), button = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<Omit<Pictured, "name">>({ portrait: null });
  const [system, setSystem] = useState<CharacterSystem | null>(null), { data: game, error } = useGame(system);
  const [name, setName] = useState("");
  return (
    <div className="char-new" ref={button}>
      <ChangeablePortrait character={{ name: name.trim() || "?", ...picture }} className="char-portrait" onSave={async choice => setPicture(p => ({ ...p, ...portraitPatch(choice) }))} />
      <input ref={input} className="session-input-text" onChange={e => setName(e.target.value)} placeholder={t("characters.newName")} maxLength={LIMITS.characterName}
             onKeyDown={e => { if (e.key === "Enter") button.current!.querySelector("button")!.click(); }} />
      <SystemSelect value={system} pick={setSystem} />
      <ActionButton className="gold-button" disabled={!!system && !game} act={async () => {
        if (!name.trim()) return { kind: "info", text: t("characters.giveName") };
        type Answer = { character: Character };
        let made = (await api.post<Answer>("/api/characters", { name, portrait: picture.portrait, system })).character;
        try {                                                      // it's made: what fails now can be done on its page
          if (picture.portrait && picture.portraitCrop) made = (await api.patch<Answer>(`/api/characters/${made.id}`, { portraitCrop: picture.portraitCrop })).character;
          if (system && game?.sheet) made = await addSheet(made.id, system, game.sheet);
        } catch (err) { toast((err as Error).message, "err"); }
        created(made);
      }}>{t("common.create")}</ActionButton>
      {system && error && <p className="error-msg" role="alert">{error.message}</p>}
      {system && game && !game.sheet && <p className="drawer-hint">{t("characters.noModel")}</p>}
    </div>
  );
}

type SelectingProps = { characters: Character[]; picked: ReadonlySet<number> | null; pick: (ids: ReadonlySet<number> | null) => void; removed: (id: number) => void };

/** "Select", then what to do with those ticked: delete them. */
function Selecting({ characters, picked, pick, removed }: SelectingProps) {
  const t = useT();
  if (!picked) return <div className="char-select"><button type="button" className="grey-button btn-compact" onClick={() => pick(new Set())}>{t("characters.select")}</button></div>;
  const free = characters.filter(c => !c.sessions.length), n = picked.size;
  return (
    <div className="char-select on">
      <span>{tn("characters.selected", n)}</span>
      {!!free.length && (
        <button type="button" className="grey-button btn-compact" onClick={() => pick(new Set([...picked, ...free.map(c => c.id)]))}>{t("characters.selectFree", { n: free.length })}</button>
      )}
      <ActionButton className="red-button btn-compact" disabled={!n} confirm={{ question: tn("characters.deleteManyAsk", n), yes: t("common.delete") }}
                    act={async () => {
                      const left = new Set(picked);
                      try {
                        for (const id of picked) { await api.delete(`/api/characters/${id}`); removed(id); left.delete(id); }
                      } finally { pick(left.size ? left : null); }              // one that fails stops it: the others stay ticked
                    }}>{t("common.delete")}</ActionButton>
      <button type="button" className="grey-button btn-compact" onClick={() => pick(null)}>{t("common.cancel")}</button>
    </div>
  );
}

/** `picked`: ticked or not, while selecting. */
function Tile({ character: c, picked, changed, onClick }: { character: Character; picked?: boolean; changed: (c: Character) => void; onClick: () => void }) {
  const t = useT();
  const n = c.files.length;
  return (
    <div className="char-tile-box">
      <button type="button" className={picked ? "char-tile picked" : "char-tile"} aria-pressed={picked} title={picked === undefined ? t("characters.edit", { name: c.name }) : c.name} onClick={onClick}>
        <Portrait character={c} className="char-portrait" />
        <div className="char-tile-info">
          <strong>{c.name}</strong>
          <span className="drawer-hint">{n ? tn("characters.files", n) : t("characters.noSheet")}</span>
          <span className="drawer-hint">{c.sessions.length ? t("characters.at", { tables: c.sessions.map(s => s.name).join(", ") }) : t("characters.noTable")}</span>
        </div>
        <span className="char-tile-edit">{picked === undefined ? <>{t("characters.editShort")} ›</> : picked ? "☑" : "☐"}</span>
      </button>
      {picked === undefined && (
        <ActionButton className={c.favorite ? "char-fav on" : "char-fav"} aria-pressed={c.favorite} aria-label={t("characters.favorite", { name: c.name })} title={t("characters.favoriteHint")}
                      act={async () => changed((await api.patch<{ character: Character }>(`/api/characters/${c.id}`, { favorite: !c.favorite })).character)}>
          <img src={bookmarkIcon} alt="" />
        </ActionButton>
      )}
    </div>
  );
}
