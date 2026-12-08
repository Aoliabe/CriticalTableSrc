// SheetSettings.tsx — folded at the bottom of a sheet: only for the character's owner, and for the table's owner, admins and
// master (who decide who sees it here).
import { useState } from "react";
import { DEFAULT_CROP, type Character, type CharacterFile, type SheetCharacter } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { libFile } from "../../../shared/libCache";
import { ActionButton } from "../../../ui/ActionButton";
import { ChangeablePortrait, portraitPatch } from "../../../ui/files/Portrait";
import type { Choice } from "../../../ui/files/PickModal";
import { SheetFiles } from "../../../ui/files/SheetFiles";
import { InlineNotice } from "../../../ui/InlineNotice";
import { useAction } from "../../../ui/useAction";
import { changeToken, changeTokenImage, linkCharacter } from "../../store/actions";
import { closeSheet, table } from "../../store/tableStore";
import { t as tr } from "../../../i18n/i18n";

type Props = {
  character: SheetCharacter;
  token: string;
  fileUrl: (f: CharacterFile) => string;
  /** shows a change that's already saved */
  changed: (patch: Partial<SheetCharacter>) => void;
  reload: () => Promise<void>;
};

export function SheetSettings({ character: c, token, fileUrl, changed, reload }: Props) {
  const [open, setOpen] = useState(c.mine && !c.files.length);
  return (
    <details className="sw-settings" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{c.mine ? tr("sheets.pictureSheetFilesWho") : tr("assets.whoSees")}</summary>
      <div className="sw-settings-body">
        {c.mine && (
          <>
            <Who character={c} token={token} changed={changed} reload={reload} />
            <div className="sw-section">
              <h4>{tr("characters.sheet")}</h4>
              <SheetFiles characterId={c.id} files={c.files} openUrl={fileUrl} changed={x => changed({ files: x.files })} />
            </div>
          </>
        )}
        {c.manager && <HereAtTheTable character={c} changed={changed} />}
        {c.mine && (
          <div className="sw-links">
            <a href={`profile.html#characters/${c.id}`} target="_blank" rel="noopener">{tr("sheets.editProfile")}</a>
            <ActionButton className="grey-button btn-compact" confirm={{ question: tr("sheets.unlinkCharacterSheetStay"), yes: tr("sheets.unlink") }}
                          act={async () => { await linkCharacter(token, null); closeSheet(c.id); }}>{tr("sheets.unlinkFromToken")}</ActionButton>
          </div>
        )}
      </div>
    </details>
  );
}

// ------------------------------------------------------------------ the picture, and the owner's own choice
function Who({ character: c, token, changed, reload }: Omit<Props, "fileUrl">) {
  /** The token can take the new picture (or framing) too. */
  async function setPortrait(choice: Choice, alsoToken: boolean) {
    await api.patch<{ character: Character }>(`/api/characters/${c.id}`, portraitPatch(choice));
    const picture = choice.assetId === undefined ? c.portrait : choice.assetId;
    const t = table.getState().tokens[token];
    if (alsoToken && picture && t)
      await changeTokenImage(t.id, await libFile(picture, t.name || "token"), choice.crop ?? c.portraitCrop ?? DEFAULT_CROP, picture);
    await reload();
  }
  const { run, notice } = useAction(async (publicSheet: boolean) => {
    changed({ publicSheet });
    try { await api.patch(`/api/characters/${c.id}`, { publicSheet }); }
    catch (err) { changed({ publicSheet: !publicSheet }); throw err; }
  }, err => err.message);

  return (
    <div className="sw-who">
      <ChangeablePortrait character={c} className="char-portrait" option={{ label: tr("sheets.alsoUseToken"), checked: true }} onSave={setPortrait} />
      <label className="char-visible"
             title={c.tableShared !== null && !c.manager ? (c.tableShared ? tr("sheets.masterSetShown") : tr("sheets.masterSetHidden")) : undefined}>
        <input type="checkbox" checked={c.publicSheet} onChange={e => void run(e.target.checked)} />
        {" "}{tr("sheets.byDefaultEveryoneAt")}
        <InlineNotice notice={notice} />
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ the table's choice
/** The owner / admins / master decide who sees it HERE (e.g. show a monster's sheet to the players). */
function HereAtTheTable({ character: c, changed }: Pick<Props, "character" | "changed">) {
  const { run, busy, notice } = useAction(async (shared: boolean | null) => {
    const before = c.tableShared;
    changed({ tableShared: shared });
    try {
      // the choice is kept on every token of this character on the table
      const tokens = Object.values(table.getState().tokens).filter(t => t.character === c.id);
      await Promise.all(tokens.map(t => changeToken(t.id, { sheetShared: shared })));
    } catch (err) { changed({ tableShared: before }); throw err; }
  }, err => err.message);

  return (
    <div className="sw-section">
      <h4>{tr("sheets.atTable")}</h4>
      <label className="char-visible">
        <input type="checkbox" checked={c.tableShared ?? c.publicSheet} disabled={busy} onChange={e => void run(e.target.checked)} />
        {" "}{tr("sheets.playersAtTableCan")}
      </label>
      {c.tableShared !== null &&
        <button type="button" className="grey-button btn-compact" disabled={busy} onClick={() => void run(null)}>{tr("sheets.useOwnerSChoice")}</button>}
      <InlineNotice notice={notice} />
    </div>
  );
}
