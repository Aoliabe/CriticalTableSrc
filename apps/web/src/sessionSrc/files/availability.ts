// availability.ts — keeping a copy of what you put on the table in your own cloud, so it can be loaded later even if nobody
// who has it is online.
import type { AssetMeta } from "@criticaltable/shared";
import { getAsset } from "../../shared/assetStore";
import { cloudProvider, saveToCloud } from "../../shared/cloudSave";
import { toast } from "../../shared/notice";
import { socket } from "../network/sockets";
import { table } from "../store/tableStore";
import { t } from "../../i18n/i18n";

const savedHere = new Set<string>();
let warned = false;

// the same file saved before from this browser: that copy is used again instead of uploading it twice
const key = (assetId: string) => `ct-cloud-${assetId}`;
const known = (assetId: string) => { try { return Number(localStorage.getItem(key(assetId))) || null; } catch { return null; } };
const remember = (assetId: string, lib: number) => { try { localStorage.setItem(key(assetId), String(lib)); } catch { /* no storage */ } };

function adviseOnce() {
  if (warned) return;
  warned = true;
  toast(table.getState().loggedIn
    ? t("table.tipConnectGoogleDrive")
    : t("table.fileSharedFromBrowser"), "info", 9000);
}

/**
 * After putting a new file on the table: saves a copy in the user's Google Drive / OneDrive (in the background) and tells the
 * table where it is. Files that came from the library already have a home (`meta.lib`) and are skipped.
 */
export async function keepAvailable(file: File, { assetId, lib: home }: AssetMeta, quiet = false) {
  if (home || savedHere.has(assetId)) return;
  savedHere.add(assetId);
  try {
    let lib = known(assetId);
    if (!lib) {
      if (!(await cloudProvider())) { if (!quiet) adviseOnce(); return; }
      lib = await saveToCloud(file);
      if (!lib) return;
      remember(assetId, lib);
    }
    socket.emit("asset:source", { assetId, lib });
  } catch (e) {
    savedHere.delete(assetId);
    if (!quiet) toast((e as Error).message || t("table.couldnTSaveCopy"), "err", 9000);
  }
}

/**
 * For things already on the table that have no saved copy yet (e.g. dropped before the cloud was connected): if this user
 * placed it and this browser has the file, saves the copy now, quietly.
 */
export async function repairSource(meta: AssetMeta, placedByMe: boolean) {
  if (meta.lib || !placedByMe || !table.getState().loggedIn) return;
  const blob = await getAsset(meta.assetId);
  if (blob) await keepAvailable(new File([blob], meta.name || "image", { type: meta.mime || blob.type }), meta, true);
}
