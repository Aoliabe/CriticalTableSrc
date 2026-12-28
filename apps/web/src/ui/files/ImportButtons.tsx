// ImportButtons.tsx — adding a file to your library from Google Drive, OneDrive or a link.
import { useState } from "react";
import googleIcon from "../../../assets/importFromGoogle.png";
import oneDriveIcon from "../../../assets/importFromOneDrive.png";
import linkIcon from "../../../assets/goldenLinkIcon.png";
import { Refused, api } from "../../shared/api";
import { linkCloud, type Provider } from "../../shared/cloudSave";
import { detectFileTypeFromMime, getFileExtension } from "../../shared/filetype";
import { MIMES, addToLibrary, type Kind, type NewFile } from "../../shared/library";
import { toast } from "../../shared/notice";
import { t, useT } from "../../i18n/i18n";
import { IconButton } from "../IconButton";
import { LinkDialog } from "./LinkDialog";
import { OneDriveDialog } from "./OneDriveDialog";

declare const google: any;

const NAMES: Record<Provider, string> = { google: "Google Drive", onedrive: "OneDrive" };

const tokenOf = async (provider: Provider) => (await api.get<{ access_token: string }>(`/api/auth/${provider}/token`)).access_token;

/** A token to talk to the provider with. Not linked yet (e.g. signed in with Google, which doesn't give Drive): links
 *  it in a window of its own, then goes on. Gives null, saying why, when that can't be done. */
async function cloudToken(provider: Provider): Promise<string | null> {
  try {
    return await tokenOf(provider);
  } catch (err) {
    if (!(err instanceof Refused && err.status === 404)) { toast((err as Error).message, "err"); return null; }
  }
  if (!(await linkCloud(provider))) { toast(t("import.connectFirst", { name: NAMES[provider] }), "err"); return null; }
  try { return await tokenOf(provider); }
  catch (err) { toast((err as Error).message, "err"); return null; }
}

/** Google's own file picker. */
function pickFromGoogle(token: string, kinds: Kind[] | undefined, picked: (f: NewFile) => void) {
  if (typeof google === "undefined" || !google.picker) return toast(t("import.googleNotLoaded"), "err");
  const view = new google.picker.DocsView().setIncludeFolders(true).setSelectFolderEnabled(true);
  if (kinds) view.setMimeTypes(kinds.map(k => MIMES[k]).join(","));
  const builder = new google.picker.PickerBuilder()
    .addView(view)
    .setOAuthToken(token)
    .setDeveloperKey(import.meta.env.VITE_GOOGLE_API_KEY);
  // the Google Cloud project number: picking a file then lets our token open it, even with only the drive.file scope
  if (import.meta.env.VITE_GOOGLE_APP_ID) builder.setAppId(import.meta.env.VITE_GOOGLE_APP_ID);
  builder
    .setCallback((data: any) => {
      if (data.action !== google.picker.Action.PICKED) return;
      const { id, name, mimeType } = data.docs[0];
      picked({ provider: "google", link: id, file_type: detectFileTypeFromMime(mimeType, name), title: name, file_extension: getFileExtension(name) });
    })
    .build()
    .setVisible(true);
}

type Props = {
  linkTitle?: string;
  verb?: "Import" | "Pick";
  /** only these */
  kinds?: Kind[];
  /** no Google Drive or OneDrive: only what others can open too */
  linksOnly?: boolean;
  onImported?: (assetId: number, file: NewFile) => void;
  /** YouTube links are taken, and go here instead of the library */
  onYoutube?: (videoId: string) => Promise<void>;
  /** markdown links are taken, and their words go here */
  onText?: (title: string, text: string) => Promise<void>;
};

export function ImportButtons({ linkTitle, verb = "Import", kinds, linksOnly = false, onImported, onYoutube, onText }: Props) {
  const t = useT();
  const how = verb === "Import" ? "import" : "pick";
  const [link, setLink] = useState(false);
  const [oneDrive, setOneDrive] = useState<string | null>(null);

  async function add(file: NewFile) {
    try {
      const id = await addToLibrary(file);
      toast(t("import.done"), "ok");
      onImported?.(id, file);
    } catch (err) {
      toast(t("import.failed", { error: (err as Error).message }), "err");
    }
  }
  const openGoogle = async () => { const t = await cloudToken("google"); if (t) pickFromGoogle(t, kinds, f => void add(f)); };
  const openOneDrive = async () => setOneDrive(await cloudToken("onedrive"));

  return (
    <>
      {!linksOnly && (<>
        <IconButton icon={googleIcon} title={t(`import.${how}From`, { name: "Google Drive" })} onClick={() => void openGoogle()} />
        <IconButton icon={oneDriveIcon} title={t(`import.${how}From`, { name: "OneDrive" })} onClick={() => void openOneDrive()} />
      </>)}
      <IconButton icon={linkIcon} title={linkTitle ?? t("import.fromLink")} onClick={() => setLink(true)} />
      {link && <LinkDialog kinds={kinds} onClose={() => setLink(false)} onPicked={async f => { await add(f); setLink(false); }}
                              onYoutube={onYoutube && (async id => { await onYoutube(id); setLink(false); })}
                              onText={onText && (async (title, text) => { await onText(title, text); setLink(false); })} />}
      {oneDrive && <OneDriveDialog token={oneDrive} kinds={kinds} onClose={() => setOneDrive(null)} onPicked={f => { setOneDrive(null); void add(f); }} />}
    </>
  );
}
