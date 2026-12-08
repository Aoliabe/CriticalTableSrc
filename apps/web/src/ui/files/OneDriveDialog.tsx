// OneDriveDialog.tsx — the folders and files of a OneDrive account; the browser asks Microsoft directly.
import { useState } from "react";
import { detectFileTypeFromMime, getFileExtension } from "../../shared/filetype";
import type { Kind, NewFile } from "../../shared/library";
import { ActionButton } from "../ActionButton";
import { Modal } from "../Modal";
import { useLoad } from "../useLoad";
import { t } from "../../i18n/i18n";

type DriveItem = { id: string; name: string; folder?: object; file?: { mimeType?: string } };
type Folder = { id?: string; name: string };

async function filesIn(token: string, folder: Folder): Promise<DriveItem[]> {
  const res = await fetch(`https://graph.microsoft.com/v1.0/me/drive/${folder.id ? `items/${folder.id}` : "root"}/children`,
    { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
  if (!res?.ok) throw new Error(t("files.couldnTOpenFolder"));
  const { value } = await res.json();
  return Array.isArray(value) ? value : [];
}

type Props = { token: string; kinds?: Kind[]; onClose: () => void; onPicked: (f: NewFile) => void };

export function OneDriveDialog({ token, kinds, onClose, onPicked }: Props) {
  const [path, setPath] = useState<Folder[]>([{ name: "root" }]);
  const [picked, setPicked] = useState<DriveItem | null>(null);
  const here = path[path.length - 1]!;
  const { data, setData, error } = useLoad(() => filesIn(token, here), [token, here.id]);
  const open = (to: Folder[]) => { setPicked(null); setData(null); setPath(to); };

  return (
    <Modal id="onedrive-modal" label={t("files.selectOnedriveFile")} onClose={onClose}>
      <h2 className="modal-title">{t("files.selectOnedriveFile")}</h2>
      <div className="breadcrumb">
        {path.map((f, i) => (
          <span key={i}>{i > 0 && " > "}<span className="breadcrumb-item" onClick={() => open(path.slice(0, i + 1))}>{f.name}</span></span>
        ))}
      </div>
      <div className="file-list">
        {error && <p role="alert">{error.message}</p>}
        {data?.filter(item => item.folder || !kinds || kinds.includes(detectFileTypeFromMime(item.file?.mimeType ?? "", item.name) as Kind)).map(item => item.folder
          ? <div key={item.id} className="folder-item" onClick={() => open([...path, { id: item.id, name: item.name }])}>{item.name}</div>
          : <div key={item.id} className={item === picked ? "file-item selected" : "file-item"} onClick={() => setPicked(item)}>{item.name}</div>)}
      </div>
      <div className="modal-actions">
        <button type="button" className="grey-button" onClick={onClose}>{t("common.cancel")}</button>
        <ActionButton id="onedrive-token-confirm" className="gold-button" act={() => {
          if (!picked) return { kind: "info", text: t("files.pickFileFirst") };
          onPicked({
            provider: "onedrive", link: picked.id, file_type: detectFileTypeFromMime(picked.file?.mimeType ?? "", picked.name),
            title: picked.name, file_extension: getFileExtension(picked.name),
          });
        }}>{t("files.import")}</ActionButton>
      </div>
    </Modal>
  );
}
