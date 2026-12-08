// AssetsPanel.tsx — your library, what your friends share, the public catalogue, and where files come from.
import { useEffect, useState } from "react";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { cloudProvider, saveToCloud } from "../../shared/cloudSave";
import { libPreview } from "../../shared/libCache";
import { libDownload, libraryPage, nameOf, type LibItem, type Shelf } from "../../shared/library";
import { ActionButton } from "../../ui/ActionButton";
import { ImportButtons } from "../../ui/files/ImportButtons";
import { InlineNotice } from "../../ui/InlineNotice";
import { ItemList } from "../../ui/ItemList";
import { Modal } from "../../ui/Modal";
import { useAction } from "../../ui/useAction";
import { useList, type List, type ListPage } from "../../ui/useLoad";
import { CloudButton } from "./CloudButton";
import { DocWindow } from "./DocWindow";
import { ReportDialog } from "./ReportDialog";

const label = (a: LibItem) => `${a.title || a.link} [${a.file_type}]`;

/** One shelf of the library, searched by name; a new search starts again from the first page. */
function useShelf(which: Shelf) {
  const [name, setName] = useState("");
  const [asked, setAsked] = useState("");                  // what the list was last loaded with
  useEffect(() => {
    const t = setTimeout(() => setAsked(name.trim()), 300);
    return () => clearTimeout(t);
  }, [name]);
  const list = useList(async (page): Promise<ListPage<LibItem>> => {
    const d = await libraryPage(which, page, 10, asked);
    return { rows: d.assets, totalPages: d.totalPages };
  }, [asked]);
  const { setPage } = list;
  useEffect(() => setPage(1), [asked, setPage]);
  return { list, name, setName, asked };
}

export function AssetsPanel() {
  const mine = useShelf("list");
  const theirs = useShelf("friends");
  const everyone = useShelf("public");
  const t = useT();
  const [shown, setShown] = useState<LibItem | null>(null);
  /** Removing a sheet or portrait takes it from the characters that use it: the question names them. */
  const removeAsk = (a: LibItem) => {
    const others = a.used_others ?? 0;
    const who = [a.used_by, others ? t("assets.othersCharacters", { n: others }) : ""].filter(Boolean).join(", ");
    return who ? t("assets.removeUsed", { who }) : t("assets.removeAsk");
  };

  useEffect(() => {                                        // something was imported, here or in a dialog
    const added = () => { mine.list.setPage(1); void mine.list.reload(); };
    window.addEventListener("media:added", added);
    return () => window.removeEventListener("media:added", added);
  });

  return (
    <>
      <div id="assetPanel" className="profile-wrapper asset-repos">
        <h3>{t("assets.repos")}</h3>
        <div className="profile-buttons-row">
          <CloudButton id="authorizeOneDriveBtn" provider="onedrive" name="OneDrive" />
          <CloudButton id="authorizeGoogleDriveBtn" provider="google" name="Google Drive" />
        </div>
      </div>

      <div id="assetList" className="profile-wrapper">
        <h2>{t("assets.title")}</h2>
        <div className="import_assets_btns">
          <div className="cog-wrapper import-buttons">
            <ImportButtons />
          </div>
        </div>
        <Search id="assetSearch" placeholder={t("assets.searchMine")} shelf={mine} />
        <ItemList id="assets" list={mine.list} pagerId="assetPagination" keyOf={a => a.asset_id}
                  empty={mine.asked ? t("assets.noMatch") : t("assets.noneMine")}>
          {a => (
            <>
              <span className="asset-name">{label(a)}</span>
              <Preview asset={a} onShow={setShown} />
              <Download asset={a} />
              <Rename asset={a} onDone={() => void mine.list.reload()} />
              <ShareRule asset={a} />
              <ActionButton className="red-button"
                            title={t("assets.removeHint")}
                            confirm={{ question: removeAsk(a), yes: t("common.remove") }}
                            act={async () => { await api.post("/api/media/delete", { asset_id: a.asset_id }); await mine.list.reload(); }}>{t("common.remove")}</ActionButton>
            </>
          )}
        </ItemList>
      </div>

      <div id="friendAssets" className="profile-wrapper">
        <h2>{t("assets.friends")}</h2>
        <Search id="friendAssetSearch" placeholder={t("assets.searchFriends")} shelf={theirs} />
        <ItemList id="friendsAssets" list={theirs.list} pagerId="friendAssetsPagination" keyOf={a => a.asset_id}
                  empty={theirs.asked ? t("assets.noMatch") : t("assets.noneFriends")}>
          {a => <Shared asset={a} onShow={setShown} mine={mine.list} />}
        </ItemList>
      </div>

      <div id="publicAssets" className="profile-wrapper">
        <h2>{t("assets.public")}</h2>
        <p className="profile-hint">{t("assets.publicHint")}</p>
        <Search id="publicAssetSearch" placeholder={t("assets.searchPublic")} shelf={everyone} />
        <ItemList id="publicAssetsList" list={everyone.list} pagerId="publicAssetsPagination" keyOf={a => a.asset_id}
                  empty={everyone.asked ? t("assets.noMatch") : t("assets.nonePublic")}>
          {a => <Shared asset={a} onShow={setShown} mine={mine.list} />}
        </ItemList>
      </div>

      {shown && (shown.file_type === "pdf" || shown.file_type === "json") && (
        <DocWindow key={shown.asset_id} assetId={shown.asset_id} title={label(shown)} pdf={shown.file_type === "pdf"} onClose={() => setShown(null)} />
      )}
      {shown && shown.file_type !== "pdf" && shown.file_type !== "json" && (
        <Modal label={label(shown)} onClose={() => setShown(null)}>
          {shown.file_type === "video"
            ? <video src={libPreview(shown.asset_id)} controls autoPlay loop muted />
            : shown.file_type === "audio" ? <audio src={libPreview(shown.asset_id)} controls autoPlay />
            : <img src={libPreview(shown.asset_id)} alt={label(shown)} />}
          <button type="button" className="grey-button" onClick={() => setShown(null)}>{t("common.close")}</button>
        </Modal>
      )}
    </>
  );
}

/** Gives your file a name (a link is shown by its address until named). */
function Rename({ asset: a, onDone }: { asset: LibItem; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false), [title, setTitle] = useState("");
  return (
    <>
      <button type="button" className="grey-button" onClick={() => { setTitle(a.title || ""); setOpen(true); }}>{t("assets.rename")}</button>
      {open && (
        <Modal label={t("assets.renameTitle")} onClose={() => setOpen(false)}>
          <h3>{t("assets.renameTitle")}</h3>
          <input className="modal-input asset-rename" type="text" maxLength={255} value={title} autoFocus
                 placeholder={a.link} onChange={e => setTitle(e.target.value)} />
          <div className="modal-actions">
            <button type="button" className="grey-button" onClick={() => setOpen(false)}>{t("common.cancel")}</button>
            <ActionButton className="gold-button" act={async () => {
              if (!title.trim()) return;
              await api.post("/api/media/rename", { asset_id: a.asset_id, title: title.trim() });
              setOpen(false); onDone();
            }}>{t("common.save")}</ActionButton>
          </div>
        </Modal>
      )}
    </>
  );
}

function Search({ id, placeholder, shelf }: { id: string; placeholder: string; shelf: ReturnType<typeof useShelf> }) {
  return (
    <input id={id} type="search" className="session-input-text asset-search" placeholder={placeholder}
           aria-label={placeholder} maxLength={100} value={shelf.name} onChange={e => shelf.setName(e.target.value)} />
  );
}

/** A row someone else shares: look at it, save it, copy it into your library, or report it. */
function Shared({ asset: a, onShow, mine }: { asset: LibItem; onShow: (a: LibItem) => void; mine: List<LibItem> }) {
  const t = useT();
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <span className="asset-name">{label(a)} · {a.display_name}</span>
      <Preview asset={a} onShow={onShow} />
      <Download asset={a} />
      <ActionButton className="grey-button" act={async () => {
        const r = await api.post<{ needsCopy?: boolean }>("/api/media/clone", { asset_id: a.asset_id });
        if (r.needsCopy) {                                   // a file in the owner's cloud: copy it into yours
          if (!(await cloudProvider())) return { kind: "info", text: t("assets.cloneNeedsCloud") };
          const copy = await saveToCloud(await fetchFile(a, t("assets.downloadFailed")));
          if (copy === null) return { kind: "info", text: t("assets.cloneNeedsCloud") };
          await api.post("/api/media/clone", { asset_id: a.asset_id, copy });
        }
        await mine.reload();
        return { kind: "ok", text: t("assets.cloned") };
      }}>{t("assets.clone")}</ActionButton>
      <button type="button" className="grey-button report-button" onClick={() => setReporting(true)}>{t("report.button")}</button>
      {reporting && <ReportDialog asset={a} onClose={() => setReporting(false)} />}
    </>
  );
}

/** Pictures, videos and sound show in a box; PDFs, .json and .txt in a window that can be moved and resized (DocWindow). */
function Preview({ asset, onShow }: { asset: LibItem; onShow: (a: LibItem) => void }) {
  const t = useT();
  return <button type="button" className="grey-button" onClick={() => onShow(asset)}>{t("assets.preview")}</button>;
}

/** The name the server gave the file, or ours. */
function savedName(header: string | null, a: LibItem): string {
  const utf = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (utf) try { return decodeURIComponent(utf); } catch { /* the plain one, then */ }
  return header?.match(/filename="([^"]+)"/i)?.[1] ?? nameOf(a);
}

/** The shared file, fetched through its owner's account, named as a download would be. */
async function fetchFile(a: LibItem, failed: string): Promise<File> {
  const res = await fetch(libDownload(a.asset_id));
  if (!res.ok) throw new Error((await res.text().catch(() => "")).slice(0, 200) || failed);
  const blob = await res.blob();
  return new File([blob], savedName(res.headers.get("Content-Disposition"), a), { type: blob.type });
}

/** Saves the file on this computer; a file that can't be fetched says so here instead of saving an error page. */
function Download({ asset }: { asset: LibItem }) {
  const t = useT();
  return (
    <ActionButton className="grey-button" act={async () => {
      const res = await fetch(libDownload(asset.asset_id));
      if (!res.ok) throw new Error((await res.text().catch(() => "")).slice(0, 200) || t("assets.downloadFailed"));
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = savedName(res.headers.get("Content-Disposition"), asset);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }}>{t("assets.download")}</ActionButton>
  );
}

function ShareRule({ asset }: { asset: LibItem }) {
  const t = useT();
  const [rule, setRule] = useState(asset.share_rule ?? "private");
  useEffect(() => setRule(asset.share_rule ?? "private"), [asset.share_rule]);
  const { run, busy, notice } = useAction(async (next: string) => {
    const before = rule;
    setRule(next);
    try { await api.post("/api/media/updateShareRule", { asset_id: asset.asset_id, share_rule: next }); }
    catch (err) { setRule(before); throw err; }
  }, () => t("assets.shareFailed"));
  return (
    <>
      <select className="share-rule select-dropdown" aria-label={t("assets.whoSees")} value={rule} disabled={busy} onChange={e => void run(e.target.value)}>
        {["private", "friends", "all"].map(r => <option key={r} value={r}>{t(`assets.share.${r}`)}</option>)}
      </select>
      <InlineNotice notice={notice} />
    </>
  );
}
