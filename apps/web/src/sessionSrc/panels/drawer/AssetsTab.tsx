// AssetsTab.tsx — pictures for the table: from this computer, your library, or what friends share.
import { useEffect, useRef, useState } from "react";
import { canChangeMap } from "@criticaltable/shared";
import { isPicture } from "../../../shared/filetype";
import { libPreview } from "../../../shared/libCache";
import { libraryPage, nameOf, type LibItem } from "../../../shared/library";
import { ActionButton } from "../../../ui/ActionButton";
import { FileInput } from "../../../ui/files/DropZone";
import { ImportButtons } from "../../../ui/files/ImportButtons";
import { InlineNotice } from "../../../ui/InlineNotice";
import type { Notice } from "../../../ui/useAction";
import { useList } from "../../../ui/useLoad";
import { shareMap } from "../../engine/map";
import { startToken } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const SHARED: Notice = { kind: "ok", text: t("common.sharedWithTableAs"), ms: 3000 };

export function AssetsTab({ active }: { active: boolean }) {
  const loggedIn = useTable(s => s.loggedIn);
  return (
    <>
      <div className="drawer-form">
        <Upload />
        {loggedIn && <div className="asset-import-buttons" title={t("drawer.addLibrary")}><ImportButtons /></div>}
      </div>
      {loggedIn ? (
        <>
          <LibrarySection label={t("drawer.myAssets")} which="list" active={active} />
          <LibrarySection label={t("drawer.friendsAssets")} which="friends" active={active} />
        </>
      ) : <p className="drawer-hint">{t("drawer.logUseSavedAsset")}</p>}
    </>
  );
}

/** A file from this computer: a map or a token? */
function Upload() {
  const maps = useTable(s => canChangeMap(s.role));
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [said, setSaid] = useState<Notice | null>(null);
  return (
    <>
      <button type="button" className="grey-button" title={t("drawer.useFileFromComputer")} onClick={() => input.current!.click()}>{t("drawer.upload")}</button>
      {file && (
        <span className="inline-confirm">
          <span>{t("drawer.useAs")}</span>
          {maps && <button type="button" className="grey-button" autoFocus onClick={() => {
            setFile(null);
            shareMap(file).then(() => setSaid(SHARED), e => setSaid({ kind: "err", text: (e as Error).message || t("common.couldNotShareMap") }));
          }}>{t("common.map")}</button>}
          <button type="button" className="gold-button" onClick={() => { setFile(null); startToken({ file }); }}>{t("common.token")}</button>
          <button type="button" className="drawer-close" aria-label={t("common.cancel")} onClick={() => setFile(null)}>×</button>
        </span>
      )}
      <InlineNotice notice={said} />
      <FileInput ref={input} accept="image/*,video/*" onFile={f => {
        setSaid(isPicture(f) ? null : { kind: "err", text: t("drawer.pickImageOrVideo") });
        setFile(isPicture(f) ? f : null);
      }} />
    </>
  );
}

// ------------------------------------------------------------------ the library
type SectionProps = { label: string; which: "list" | "friends"; active: boolean };

function LibrarySection({ label, which, active }: SectionProps) {
  const list = useList(async page => {
    const d = await libraryPage(which, page, 8);
    return { rows: d.assets, totalPages: d.totalPages };
  });
  const { reload, setPage } = list;
  useEffect(() => { if (active) void reload(); }, [active]);       // it may have changed elsewhere
  useEffect(() => {
    if (which !== "list") return;
    const added = () => { setPage(1); void reload(); };
    window.addEventListener("media:added", added);
    return () => window.removeEventListener("media:added", added);
  }, [which, reload, setPage]);

  return (
    <div className="drawer-asset-section">
      <h4 className="drawer-sub">{label}</h4>
      <ul className="drawer-list">
        {list.error ? <li className="drawer-hint">{t("drawer.couldNotLoadList")}</li>
          : list.rows?.length === 0 && <li className="drawer-hint">{t("sessions.none")}</li>}
        {list.rows?.map(a => <AssetRow key={a.asset_id} asset={a} own={which === "list"} />)}
      </ul>
      <div className="drawer-pager">
        {list.totalPages > 1 && (
          <>
            <button type="button" className="grey-button" aria-label={t("drawer.previousPage")} disabled={list.page <= 1} onClick={() => setPage(list.page - 1)}>‹</button>
            <span className="drawer-hint">{list.page} / {list.totalPages}</span>
            <button type="button" className="grey-button" aria-label={t("drawer.nextPage")} disabled={list.page >= list.totalPages} onClick={() => setPage(list.page + 1)}>›</button>
          </>
        )}
      </div>
    </div>
  );
}

/** Downloads a library file (own or a friend's shared one) so it can be shared peer-to-peer. */
async function download(a: LibItem): Promise<File> {
  const res = await fetch(libPreview(a.asset_id));
  if (!res.ok) throw new Error(t("drawer.couldNotDownload"));
  const blob = await res.blob();
  const type = blob.type && blob.type !== "application/octet-stream" ? blob.type : a.file_type === "video" ? "video/mp4" : "image/png";
  return new File([blob], nameOf(a).slice(0, 120), { type });
}

function AssetRow({ asset: a, own }: { asset: LibItem; own: boolean }) {
  // your own library items already live in your cloud: the table just remembers which one
  const lib = own ? a.asset_id : undefined;
  const maps = useTable(s => canChangeMap(s.role));
  const usable = a.file_type === "image" || a.file_type === "video";      // anything else (PDFs…) just opens
  return (
    <li className="drawer-row asset-row">
      <span className="drawer-name" title={a.title || a.link}>{a.title || a.link}{a.display_name && ` · ${a.display_name}`}</span>
      <span className="asset-actions">
        {usable ? (
          <>
            {maps && <ActionButton className="grey-button btn-compact" title={t("drawer.useAsMapEveryone")}
                                   act={async () => { await shareMap(await download(a), lib); return SHARED; }}>{t("common.map")}</ActionButton>}
            <ActionButton className="gold-button btn-compact" title={t("drawer.addAsToken")}
                          act={async () => startToken({ file: await download(a), lib })}>{t("common.token")}</ActionButton>
          </>
        ) : (
          <>
            <span className="asset-type" title={t("drawer.canTBeUsed")}>{(a.file_type || "file").toUpperCase()}</span>
            <a className="grey-button btn-compact" href={libPreview(a.asset_id)} target="_blank" rel="noopener" title={t("common.openNewTab")}>{t("drawer.open")}</a>
          </>
        )}
      </span>
    </li>
  );
}
