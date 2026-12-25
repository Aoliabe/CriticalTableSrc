// CharactersPanel.tsx — your characters live with you and go to any table (Level 1): a name, a picture and sheet files.
// The tab shows them all (and deletes several at once: Select); a character's own page is profile.html#characters/12.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LIMITS, type Character } from "@criticaltable/shared";
import { tn, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { useHash } from "../../ui/useHash";
import { useLoad } from "../../ui/useLoad";
import { CharacterPage } from "./CharacterPage";
import { Portrait } from "../../ui/files/Portrait";

const go = (id: number | null) => { location.hash = id ? `characters/${id}` : "characters"; };

export function CharactersPanel() {
  const t = useT();
  const { data, setData, error } = useLoad(async () => (await api.get<{ characters: Character[] }>("/api/characters")).characters, []);
  const open = Number(/^characters\/(\d+)$/.exec(useHash())?.[1]);
  const c = data?.find(x => x.id === open), one = !!c;
  // back from a character, the list is where it was (the page scrolls inside <body>)
  const at = useRef(0), wasOne = useRef(false);
  useLayoutEffect(() => {
    if (one !== wasOne.current) document.body.scrollTop = one ? 0 : at.current;
    wasOne.current = one;
  }, [one]);
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);      // selecting: those ticked
  if (error) return <Panel><p className="drawer-hint">{error.message}</p></Panel>;
  if (!data) return <Panel />;

  if (c) return (
    <Panel>
      <CharacterPage key={c.id} character={c} onBack={() => go(null)}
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
      {/* straight to its page, to add a picture and a sheet */}
      <NewCharacter created={n => { setData(list => [...list!, n]); go(n.id); }} />
      {!!own.length && <Selecting characters={own} picked={picked} pick={setPicked} removed={id => setData(list => list!.filter(x => x.id !== id))} />}
      <div className="char-grid">
        {!own.length && <p className="empty-tab-msg">{t("characters.none")}</p>}
        {[...own].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(x =>
          <Tile key={x.id} character={x} picked={picked ? picked.has(x.id) : undefined}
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
  return (
    <div className="char-new" ref={button}>
      <input ref={input} className="session-input-text" placeholder={t("characters.newName")} maxLength={LIMITS.characterName}
             onKeyDown={e => { if (e.key === "Enter") button.current!.querySelector("button")!.click(); }} />
      <ActionButton className="gold-button" act={async () => {
        const name = input.current!.value;
        if (!name.trim()) return { kind: "info", text: t("characters.giveName") };
        created((await api.post<{ character: Character }>("/api/characters", { name })).character);
      }}>{t("common.create")}</ActionButton>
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
function Tile({ character: c, picked, onClick }: { character: Character; picked?: boolean; onClick: () => void }) {
  const t = useT();
  const n = c.files.length;
  return (
    <button type="button" className={picked ? "char-tile picked" : "char-tile"} aria-pressed={picked} title={picked === undefined ? t("characters.edit", { name: c.name }) : c.name} onClick={onClick}>
      <Portrait character={c} className="char-portrait" />
      <div className="char-tile-info">
        <strong>{c.name}</strong>
        <span className="drawer-hint">{n ? tn("characters.files", n) : t("characters.noSheet")}</span>
        <span className="drawer-hint">{c.sessions.length ? t("characters.at", { tables: c.sessions.map(s => s.name).join(", ") }) : t("characters.noTable")}</span>
      </div>
      <span className="char-tile-edit">{picked === undefined ? <>{t("characters.editShort")} ›</> : picked ? "☑" : "☐"}</span>
    </button>
  );
}
