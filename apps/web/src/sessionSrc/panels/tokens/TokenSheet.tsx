// TokenSheet.tsx — the sheet behind a token, in Token → More: only its owner links one of their characters (or a new one), changes
// it for another, or adds and replaces the sheet's files. Those files are the character's, so only for their own.
import { useState } from "react";
import type { CharacterFile, Token } from "@criticaltable/shared";
import { ownSheetUrl } from "../../../shared/libCache";
import { SheetFiles } from "../../../ui/files/SheetFiles";
import { useLoad } from "../../../ui/useLoad";
import { openCharacterSheet, reloadSheet } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { LinkCharacter } from "./TokenCard";
import { myCharacters } from "./myCharacters";
import { t as tr } from "../../../i18n/i18n";

export function TokenSheet({ token: t, editable }: { token: Token; editable: boolean }) {
  const mine = useTable(s => s.loggedIn && t.owner === s.myKey);
  const [changing, setChanging] = useState(false);
  const { data: character, setData } = useLoad(async () =>
    (mine && t.character ? (await myCharacters()).find(c => c.id === t.character) : undefined) ?? null, [mine, t.character]);
  if (!editable || !mine) return null;

  return (
    <div className="tv-sheet">
      <span className="td-label">{tr("characters.sheet")}</span>
      {(!t.character || changing)
        ? <LinkCharacter key={t.character ?? 0} token={t} opens={false} done={() => setChanging(false)} />
        : <>
            <span className="tv-sheet-name">
              {character?.name}
              <button type="button" className="link-button" onClick={() => setChanging(true)}>{tr("token.changeCharacter")}</button>
            </span>
            {character && (
              <SheetFiles characterId={character.id} files={character.files} openUrl={(f: CharacterFile) => ownSheetUrl(character.id, f)}
                          view={f => openCharacterSheet(character.id, f.id, t.id)}
                          changed={c => { setData(c); void myCharacters(true); reloadSheet(c.id); }} />
            )}
          </>}
    </div>
  );
}
