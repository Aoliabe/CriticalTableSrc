// files.ts — where the workshop's systems live: the maker's Google Drive or OneDrive (through their library), a file on the
// computer, or the shelf (systems others made public, cloned into your own cloud). Saved systems are marked "system" in the
// library, so the shelf lists them once they're public. The file carries its converters and model sheets (up to 4 MB).
import { SYSTEM_FILE_BYTES, type ReadSystem } from "@criticaltable/shared";
import { api } from "../shared/api";
import { CloudError, cloudProvider, overwriteInCloud, saveToCloud, type Provider } from "../shared/cloudSave";
import { libText } from "../shared/libCache";
import { isScript, myLibrary, nameOf, type LibItem } from "../shared/library";
import { readSystemFile } from "@criticaltable/shared";
import { t } from "../i18n/i18n";
import { fileOf, type Draft, type Origin } from "./draft";

const IN_CLOUD = (a: LibItem) => a.provider === "google" || a.provider === "onedrive";
const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || t("systemShop.fileName")}.json`;

function asFile(d: Draft): File {
  const text = JSON.stringify(fileOf(d), null, 1);
  if (text.length > SYSTEM_FILE_BYTES) throw new Error(t("systemShop.tooBig"));
  return new File([text], fileName(d.system.name), { type: "application/json" });
}

/**
 * Keeps the system in your cloud: over the file it came from (renamed with the system), else over one of the same name, else as
 * a new file. Marks it a system; `shared` makes it public (on the shelf), and unticked takes a public one back to private. Its id.
 */
export async function saveSystemFile(d: Draft, origin: Origin): Promise<number> {
  const file = asFile(d);
  const mine = (await myLibrary()).filter(a => a.file_type === "json" && IN_CLOUD(a));
  const there = mine.find(a => a.asset_id === origin.assetId) ?? mine.find(a => a.title === file.name);
  let id: number;
  if (there) {
    await overwriteInCloud(there.provider as Provider, there.link, file);
    if (there.title !== file.name) await api.post("/api/media/rename", { asset_id: there.asset_id, title: file.name });
    id = there.asset_id;
  } else {
    if (!await cloudProvider()) throw new CloudError(t("systemShop.connectCloud"));
    const saved = await saveToCloud(file);
    if (saved === null) throw new CloudError(t("systemShop.connectCloud"));
    id = saved;
  }
  await api.post("/api/media/json-kind", { asset_id: id, kind: "system" });
  const rule = origin.shared ? "all" : there?.share_rule === "all" ? "private" : null;
  if (rule && rule !== there?.share_rule) await api.post("/api/media/updateShareRule", { asset_id: id, share_rule: rule });
  return id;
}

/** The system saved by the browser as a file. */
export function downloadSystem(d: Draft) {
  const file = asFile(d), url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The JSON files of your library (not converter scripts): systems, and sheets to be model sheets. */
export const myJsonFiles = async () => (await myLibrary()).filter(a => a.file_type === "json" && !isScript(nameOf(a)));

/** A library file's system; throws what to tell people when it isn't one. */
export async function readLibrarySystem(a: Pick<LibItem, "asset_id" | "title">): Promise<{ file: ReadSystem; text: string }> {
  const text = await libText(a.asset_id);
  const file = readSystemFile(text, a.title ?? "");
  if (!file) throw new Error(t("systems.notSystemFile"));
  return { file, text };
}

/**
 * Another's public system copied into your library (a file in their cloud is copied into yours first). The copy's id when it's
 * known (a link's copy, or one cloned before, isn't), and the system.
 */
export async function cloneSystem(a: LibItem): Promise<{ copy: number | null; file: ReadSystem }> {
  const { file, text } = await readLibrarySystem(a);
  const r = await api.post<{ needsCopy?: boolean }>("/api/media/clone", { asset_id: a.asset_id });
  if (!r.needsCopy) return { copy: null, file };
  if (!(await cloudProvider())) throw new CloudError(t("systemShop.connectCloud"));
  const copy = await saveToCloud(new File([text], nameOf(a), { type: "application/json" }));
  if (copy === null) throw new CloudError(t("systemShop.connectCloud"));
  await api.post("/api/media/clone", { asset_id: a.asset_id, copy });
  return { copy, file };
}
