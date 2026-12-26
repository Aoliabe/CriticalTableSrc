// TokenDetails.tsx — everything about a token, in the Game master or Adventure panel: its picture and framing, name, size, resources, notes,
// remove. Opened from the card's "More…" button.
import { useEffect, useRef, useState } from "react";
import { DEFAULT_CROP, runsTable, type Crop, type Token, type TokenPatch } from "@criticaltable/shared";
import { isPicture, tooBigToMove } from "../../../shared/filetype";
import { libFile } from "../../../shared/libCache";
import type { FramingEditor } from "../../../shared/tokenEditor";
import { ActionButton } from "../../../ui/ActionButton";
import { FileInput } from "../../../ui/files/DropZone";
import { Framing } from "../../../ui/files/Framing";
import { InlineNotice } from "../../../ui/InlineNotice";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import type { Notice } from "../../../ui/useAction";
import { useLoad } from "../../../ui/useLoad";
import { kindOf, mediaUrl } from "../../files/mediaUrls";
import { changeToken, changeTokenImage, removeToken } from "../../store/actions";
import { closeDetails, kindHere, mayEdit, ownSheet } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { NameField, HpViewField, MapField, NotesField, SizeField, TokenResources, isBlurred, useTokenChange } from "./fields";
import { fillToken } from "../sheets/sheetValues";
import { HideButton } from "./HideButton";
import { KindField } from "./KindField";
import { TokenSheet } from "./TokenSheet";
import { myCharacters } from "./myCharacters";
import { t as tr } from "../../../i18n/i18n";

export function TokenDetails({ id }: { id: string }) {
  const t = useTable(s => s.tokens[id]);
  const runs = useTable(s => runsTable(s.role)), light = useLight();
  useTable(s => s.members);
  const view = useRef<HTMLElement>(null);
  const { change, notice } = useTokenChange(id);
  useEffect(() => {                                           // from its top; and the tabs from theirs, when back
    const panel = view.current?.closest("aside");
    if (panel) panel.scrollTop = 0;
    return () => { if (panel) panel.scrollTop = 0; };
  }, []);
  if (!t) return null;
  const editable = mayEdit(t);
  const fields = { token: t, editable, change, prefix: "tv" } as const;

  return (
    <section className="drawer-view" ref={view}>
      <div className="drawer-view-head">
        <button type="button" className="drawer-back" title={tr("token.backDoesnTSave")} onClick={closeDetails}>{tr("token.back")}</button>
        <h4 className="drawer-pane-title">{t.name || tr("common.token")}</h4>
      </div>
      <div className="drawer-view-body">
        <div className="token-view">
          {!t.blur && !light && <TokenSheet token={t} editable={editable} />}
          <TokenPicture token={t} editable={editable} change={change} />
          {runs && <KindField kind={kindHere(t)} onKind={kind => change({ kind })} owner={t.owner} onOwner={owner => change({ owner })} />}
          <NameField {...fields} />
          <SizeField {...fields} />
          <div className="td-res-wrap"><span className="td-label">{tr("common.resources")}</span><div className="tv-res"><TokenResources {...fields} /></div>
            {!!t.character && editable && !t.blur && (
              <ActionButton className="grey-button btn-compact tv-from-sheet" title={tr("token.takesTheseFromCharacter")} act={async () => {
                const filled = await fillToken(id, true);
                return filled.length ? { kind: "ok", text: tr("token.asOnSheet", { names: filled.map(r => r.name).join(", ") }), ms: 4000 } : { kind: "info", text: tr("token.sheetSaysNothingAbout") };
              }}>{tr("token.fromSheet")}</ActionButton>
            )}
          </div>
          <HpViewField {...fields} />
          <MapField token={t} />
          {!isBlurred(t) && <NotesField {...fields} />}
          <InlineNotice notice={notice} />
          <div className="tc-actions">
            <HideButton token={t} />
            <ActionButton className="red-button tv-remove" disabled={!editable} confirm={{ question: tr(ownSheet(t) ? "token.removeFromTableSheet" : "token.removeFromTable"), yes: tr("common.remove") }}
                          act={() => removeToken(id)}>{tr("token.removeFromTable2")}</ActionButton>
          </div>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ the picture
/** A new picture: framed right here, put on the table with "Save image". */
type NewImage = { file: File; lib?: number; url: string; crop: Crop };

function TokenPicture({ token: t, editable, change }: { token: Token; editable: boolean; change: (patch: TokenPatch) => void }) {
  const { data: url, error } = useLoad(() => mediaUrl(t.asset), [t.asset.assetId]);
  const { data: character } = useLoad(async () =>
    (editable && t.character ? (await myCharacters()).find(c => c.id === t.character) : undefined) ?? null, [editable, t.character]);
  const [next, setNext] = useState<NewImage | null>(null);
  const [said, setSaid] = useState<Notice | null>(null);
  const editor = useRef<FramingEditor | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (next) URL.revokeObjectURL(next.url); }, [next]);

  const use = (file: File, lib?: number, crop: Crop = DEFAULT_CROP) => {
    if (!isPicture(file)) return setSaid({ kind: "err", text: tr("token.pickImageVideoFile") });
    if (tooBigToMove(file)) return setSaid({ kind: "err", text: tr("token.movingTooBig", { mb: 20 }) });
    setNext({ file, lib, crop, url: URL.createObjectURL(file) });
    setSaid({ kind: "info", text: tr("token.frameThenSaveImage"), ms: 4000 });
  };
  const shown = next ? { url: next.url, type: kindOf(next.file.type), crop: next.crop }
    : url ? { url, type: kindOf(t.asset.mime), crop: t.crop } : null;
  // a token linked to one of your characters can take the character's picture
  const portrait = character?.portrait && character.portrait !== t.asset.lib ? character.portrait : null;

  return (
    <>
      {shown ? <Framing key={shown.url} className="tv-frame token-editor-slot" {...shown} editor={editor} onFile={editable ? f => use(f) : undefined} />
        : <div className="tv-frame token-editor-slot">{error && tr("token.imageHasnTArrived")}</div>}
      <label className="char-visible tv-own-border"><input type="checkbox" checked={!!t.ownBorder} disabled={!editable} onChange={e => change({ ownBorder: e.target.checked })} /> {tr("token.ownBorder")}</label>
      <div className="tv-frame-actions">
        <button type="button" className="grey-button tv-change-img" title={tr("token.pickAnotherImageVideo")} disabled={!editable}
                onClick={() => input.current!.click()}>{tr("token.changeImage")}</button>
        {portrait && (
          <ActionButton className="grey-button tv-char-img" act={async () => {
            const file = await libFile(portrait, character!.name).catch(() => { throw new Error(tr("token.couldnTLoadPicture")); });
            use(file, portrait, character!.portraitCrop);
          }}>{tr("token.useCharacterSPicture")}</ActionButton>
        )}
        <ActionButton className="gold-button tv-save-frame" disabled={!editable} act={async () => {
          const crop = editor.current?.getCrop() ?? DEFAULT_CROP;
          setSaid(null);
          if (next) {
            await changeTokenImage(t.id, next.file, crop, next.lib);
            setNext(null);
            return { kind: "ok", text: tr("token.tokenHasNewImage"), ms: 2500 };
          }
          if (!editor.current) return;
          await changeToken(t.id, { crop });
          return { kind: "ok", text: tr("common.saved"), ms: 2500 };
        }}>{tr("token.saveImage")}</ActionButton>
        {editable && <LibraryRow kinds={["image", "video"]} onPick={async (id, title) => use(await libFile(id, title.replace(/\.[^.]+$/, "")), id)} />}
        <InlineNotice notice={said} />
        <FileInput ref={input} className="tv-file" accept="image/*,video/*" onFile={f => use(f)} />
      </div>
    </>
  );
}
