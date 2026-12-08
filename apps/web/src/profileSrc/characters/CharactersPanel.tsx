// CharactersPanel.tsx — your characters live with you and go to any table (Level 1): a name, a picture and sheet files.
// The tab shows them all; a character's own page is profile.html#characters/12.
import { useRef, type ReactNode } from "react";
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
  if (error) return <Panel><p className="drawer-hint">{error.message}</p></Panel>;
  if (!data) return <Panel />;

  const c = data.find(x => x.id === open);
  if (c) return (
    <Panel>
      <CharacterPage key={c.id} character={c} onBack={() => go(null)}
                     changed={n => setData(list => list!.map(x => (x.id === n.id ? n : x)))}
                     removed={() => { setData(list => list!.filter(x => x.id !== c.id)); go(null); }} />
    </Panel>
  );
  return (
    <Panel>
      <div className="char-head">
        <h2>{t("characters.mine")}</h2>
      </div>
      {/* straight to its page, to add a picture and a sheet */}
      <NewCharacter created={n => { setData(list => [...list!, n]); go(n.id); }} />
      <div className="char-grid">
        {!data.length && <p className="empty-tab-msg">{t("characters.none")}</p>}
        {[...data].sort((a, b) => a.name.localeCompare(b.name)).map(x => <Tile key={x.id} character={x} />)}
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

function Tile({ character: c }: { character: Character }) {
  const t = useT();
  const n = c.files.length;
  return (
    <button type="button" className="char-tile" title={t("characters.edit", { name: c.name })} onClick={() => go(c.id)}>
      <Portrait character={c} className="char-portrait" />
      <div className="char-tile-info">
        <strong>{c.name}</strong>
        <span className="drawer-hint">{n ? tn("characters.files", n) : t("characters.noSheet")}</span>
        <span className="drawer-hint">{c.sessions.length ? t("characters.at", { tables: c.sessions.map(s => s.name).join(", ") }) : t("characters.noTable")}</span>
      </div>
      <span className="char-tile-edit">{t("characters.editShort")} ›</span>
    </button>
  );
}
