// PickModal.tsx — the picture / file dialog: the picture in its circle (drag to frame, zoom; drop a new one on it; ✕ to
// remove), and one row of small icons: Google Drive, OneDrive, a link, your library. Cancel / Save. Picking or dropping only
// previews; nothing changes until Save.
import { useEffect, useRef, useState } from "react";
import type { Crop } from "@criticaltable/shared";
import libraryIcon from "../../../assets/assetsIcon.png";
import { saveToCloudOnce } from "../../shared/cloudSave";
import { libUrl } from "../../shared/libCache";
import { ACCEPT, kindList, kindName, kindOfFile, myLibrary, nameOf, type Kind, type LibItem } from "../../shared/library";
import type { FramingEditor } from "../../shared/tokenEditor";
import { IconButton } from "../IconButton";
import { InlineNotice } from "../InlineNotice";
import { Modal } from "../Modal";
import { useAction, type Notice } from "../useAction";
import { useLoad } from "../useLoad";
import { DropZone } from "./DropZone";
import { Framing } from "./Framing";
import { ImportButtons } from "./ImportButtons";
import { t } from "../../i18n/i18n";

/** What's shown: a URL, or a library item (loaded from this browser's cache when it can be). */
export type Shown = { url?: string; lib?: number; type: string; title?: string; crop?: Crop };
/** assetId: undefined = keep, null = remove */
export type Choice = { assetId?: number | null; crop?: Crop };

export type PickModalProps = {
  title: string;
  kinds: Kind[];
  /** a round picture you frame (profile and character pictures) */
  framing?: boolean;
  /** what's there now */
  current?: Shown | null;
  /** library items already used */
  exclude?: number[];
  /** show ✕ on the picture */
  canRemove?: boolean;
  /** one extra checkbox, e.g. "Also use it for this token" */
  option?: { label: string; checked: boolean };
  /** Throws what to tell people when it didn't work; otherwise the dialog closes. */
  onSave: (choice: Choice, option: boolean) => Promise<void>;
  onClose: () => void;
};

export function PickModal({ title, kinds, framing, current = null, exclude, canRemove, option, onSave, onClose }: PickModalProps) {
  const [shown, setShown] = useState<Shown | null>(current);
  const [pending, setPending] = useState<number | null | undefined>(undefined);      // the new choice (undefined: unchanged)
  const [uploading, setUploading] = useState(false);
  const [checked, setChecked] = useState(option?.checked ?? false);
  const [library, setLibrary] = useState(false);
  const [said, setSaid] = useState<Notice | null>(null);
  const editor = useRef<FramingEditor | null>(null);
  const turn = useRef(0);                                  // the newest pick wins over slower ones
  useEffect(() => () => { turn.current++; }, []);

  const show = (s: Shown | null) => { turn.current++; editor.current = null; setSaid(null); setUploading(false); setShown(s); };
  const choose = (id: number, type: string, name?: string) => {
    if (!kinds.includes(type as Kind)) return setSaid({ kind: "info", text: t("files.sDoesnTFit", { type: kindName(type) }) });
    show({ lib: id, type, title: name });
    setPending(id);
  };

  /** A file dropped (or chosen) from the computer: shown at once, saved to your cloud once, used on Save. */
  async function dropped(f: File) {
    const kind = kindOfFile(f);
    if (!kind || !kinds.includes(kind)) return setSaid({ kind: "err", text: t("files.fileDoesnTFitUse", { kinds: kindList(kinds) }) });
    if (!localStorage.getItem("ownerId"))
      return setSaid({ kind: "info", ms: 8000, text: t("files.connectGoogleDriveOnedrive3") });
    show({ url: URL.createObjectURL(f), type: kind, title: f.name });
    const mine = turn.current;
    setPending(undefined);
    setUploading(true);
    try {
      const id = await saveToCloudOnce(f);
      if (mine !== turn.current) return;
      if (!id) throw new Error(t("files.couldnTSaveFile"));
      setPending(id);
      setUploading(false);
    } catch (e) {
      if (mine !== turn.current) return;
      show(current);
      setSaid({ kind: "err", text: (e as Error).message || t("files.couldnTSaveFile") });
    }
  }

  const save = useAction(async () => {
    const choice: Choice = { assetId: pending };
    if (editor.current && (pending !== undefined || editor.current.isDirty())) choice.crop = editor.current.getCrop();
    if (choice.assetId !== undefined || choice.crop) await onSave(choice, checked);       // else nothing changed
    onClose();
  }, err => err.message || t("files.couldnTSave"));

  return (
    <Modal label={title} overlay="pick-modal" className="modal-content pick-content" onClose={onClose}>
      <h3 className="modal-title">{title}</h3>
      <div className="pick-stage">
        <Stage kinds={kinds} shown={shown} framing={framing} editor={editor} onFile={f => void dropped(f)}
               onRemove={canRemove ? () => { show(null); setPending(null); } : undefined} />
        <InlineNotice notice={said} />
      </div>
      {library && <Library kinds={kinds} exclude={exclude ?? []}
                           onUse={a => { choose(a.asset_id, a.file_type, nameOf(a)); setLibrary(false); }} />}
      {option && (
        <label className="char-visible pick-option">
          <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} /> {option.label}
        </label>
      )}
      <div className="pick-bar">
        <div className="pick-icons">
          <ImportButtons verb="Pick" linkTitle={t("files.useLink")} onImported={(id, f) => choose(id, f.file_type, f.title)} />
          <IconButton className={library ? "icon-button active" : "icon-button"} icon={libraryIcon} title={t("files.chooseFromLibrary")}
                      onClick={() => setLibrary(!library)} />
        </div>
        <div className="pick-buttons">
          <button type="button" className="grey-button" onClick={onClose}>{t("common.cancel")}</button>
          <button type="button" className="gold-button" disabled={uploading || save.busy} onClick={() => void save.run()}>
            {uploading ? t("files.savingCloud") : save.busy ? t("common.saving") : t("account.save")}
          </button>
          <InlineNotice notice={save.notice} />
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ the picture (or file) in the middle
type StageProps = {
  kinds: Kind[]; shown: Shown | null; framing?: boolean; editor: { current: FramingEditor | null }; onFile: (f: File) => void; onRemove?: () => void;
};

function Stage({ kinds, shown, framing, editor, onFile, onRemove }: StageProps) {
  const { data: url, error } = useLoad(async () => shown?.url ?? (shown?.lib ? await libUrl(shown.lib) : ""), [shown]);
  const what = kinds.includes("image") ? t("files.picture") : t("files.file");
  const drop = { accept: kinds.map(k => ACCEPT[k]).join(","), onFile, "aria-label": t("files.dropClickChooseOne", { what }) };
  const mask = <div className="drop-mask">{t("files.dropOrClick", { what })}</div>;

  if (!framing)
    return <DropZone {...drop} className="pick-preview drop-target"><FileCard shown={shown} url={url} />{mask}</DropZone>;
  if (shown && url)
    return <Framing key={url} className="pick-editor" url={url} type={shown.type} crop={shown.crop} editor={editor} onFile={onFile} onRemove={onRemove} />;
  if (shown && !error) return <div className="pick-frame-wrap" />;                         // on its way
  return (
    <div className="pick-frame-wrap">
      <DropZone {...drop} className="token-frame token-editor-frame pick-empty-frame drop-target">
        <span className="pick-empty">{shown ? t("files.canTLoadPicture") : t("files.noPicture")}</span>{mask}
      </DropZone>
    </div>
  );
}

/** A file (PDF, or a picture that isn't framed): a card, or the picture itself. */
function FileCard({ shown, url }: { shown: Shown | null; url: string | null }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  if (!shown) return <span className="pick-empty">{t("files.nothingYet")}</span>;
  if (shown.type === "pdf" || shown.type === "audio" || (!shown.url && !shown.lib))
    return <div className="pick-file"><span className="asset-type">{shown.type.toUpperCase()}</span><span>{shown.title || t("common.file")}</span></div>;
  if (broken) return <span className="pick-empty">{shown.title || t("common.file")}</span>;
  return url ? <img src={url} alt="" onError={() => setBroken(true)} /> : null;
}

// ------------------------------------------------------------------ your library: search, the matching files, Use
type LibraryProps = { kinds: Kind[]; exclude: number[]; onUse: (a: LibItem) => void };

function Library({ kinds, exclude, onUse }: LibraryProps) {
  const { data } = useLoad(myLibrary, []);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const q = search.trim().toLowerCase();
  const items = (data ?? []).filter(a => kinds.includes(a.file_type as Kind) && !exclude.includes(a.asset_id)
    && (!q || (a.title || a.link).toLowerCase().includes(q)));
  const chosen = items.find(a => a.asset_id === picked);

  return (
    <div className="pick-lib">
      <div className="pick-lib-row">
        <input type="search" className="session-input-text" placeholder={t("files.searchLibrary")} aria-label={t("files.searchLibrary")} autoFocus
               value={search} onChange={e => setSearch(e.target.value)}
               onKeyDown={e => { const a = chosen ?? items[0]; if (e.key === "Enter" && a) onUse(a); }} />
        <button type="button" className="grey-button btn-compact" disabled={!chosen} onClick={() => onUse(chosen!)}>{t("files.use")}</button>
      </div>
      <div className="pick-lib-list" role="listbox">
        {!data ? <p className="pick-empty">{t("files.loadingLibrary")}</p>
          : !items.length && <p className="pick-empty">{q ? t("common.nothingMatches") : t("files.nothingFitsHereLibrary")}</p>}
        {items.map(a => (
          <button key={a.asset_id} type="button" role="option" aria-selected={a === chosen}
                  className={a === chosen ? "pick-lib-item selected" : "pick-lib-item"}
                  onClick={() => setPicked(a.asset_id)} onDoubleClick={() => onUse(a)}>
            <span className="asset-type">{a.file_type.toUpperCase()}</span><span>{nameOf(a)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
