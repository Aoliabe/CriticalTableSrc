// files.ts — where the workshop's systems live: the maker's Google Drive or OneDrive (through their library), a file on the
// computer, or the shelf (systems others made public, cloned into your own cloud). Saved systems are marked "system" in the
// library, so the shelf lists them once they're public. The file carries its converters and model sheets (up to 4 MB).
import { SYSTEM_FILE_BYTES, type ReadSystem } from "@criticaltable/shared";
import { api } from "../shared/api";
import { CloudError, cloudProvider, overwriteInCloud, saveToCloud, type Provider } from "../shared/cloudSave";
import { libText } from "../shared/libCache";
import { isScript, myLibrary, nameOf, type JsonKind, type LibItem } from "../shared/library";
import { readSystemFile } from "@criticaltable/shared";
import { t } from "../i18n/i18n";
import { fileOf, type Draft, type Origin } from "./draft";

const IN_CLOUD = (a: LibItem) => a.provider === "google" || a.provider === "onedrive";
/** The workshop's name of a file as one the computer takes; `none`: when nothing's left of it. */
export const jsonFileName = (name: string, none: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || none}.json`;

function asFile(d: Draft): File {
  const text = JSON.stringify(fileOf(d), null, 1);
  if (text.length > SYSTEM_FILE_BYTES) throw new Error(t("systemShop.tooBig"));
  return new File([text], jsonFileName(d.system.name, t("systemShop.fileName")), { type: "application/json" });
}

export const saveSystemFile = async (d: Draft, origin: Origin) => saveJsonFile(asFile(d), origin, "system", t("systemShop.connectCloud"));

/**
 * Keeps the file in your cloud: over the one it came from (renamed with it), else over one of the same name, else as a new file.
 * Marks it as what it is; `shared` makes it public (on the shelf), and unticked takes a public one back to private. Its id.
 * `connect`: what to say when no cloud is linked.
 */
export async function saveJsonFile(file: File, origin: Origin, kind: JsonKind, connect: string): Promise<number> {
  const mine = (await myLibrary()).filter(a => a.file_type === "json" && IN_CLOUD(a));
  const there = mine.find(a => a.asset_id === origin.assetId) ?? mine.find(a => a.title === file.name);
  let id: number;
  if (there) {
    await overwriteInCloud(there.provider as Provider, there.link, file);
    if (there.title !== file.name) await api.post("/api/media/rename", { asset_id: there.asset_id, title: file.name });
    id = there.asset_id;
  } else {
    if (!await cloudProvider()) throw new CloudError(connect);
    const saved = await saveToCloud(file);
    if (saved === null) throw new CloudError(connect);
    id = saved;
  }
  await api.post("/api/media/json-kind", { asset_id: id, kind });
  const rule = origin.shared ? "all" : there?.share_rule === "all" ? "private" : null;
  if (rule && rule !== there?.share_rule) await api.post("/api/media/updateShareRule", { asset_id: id, share_rule: rule });
  return id;
}

/** A new file of your cloud, whatever is there: one of the same name keeps its own ("Name (2)"). Its id. */
export async function saveNewJson(name: string, text: string, kind: JsonKind, connect: string): Promise<number> {
  if (!await cloudProvider()) throw new CloudError(connect);
  const taken = new Set((await myLibrary()).map(a => a.title));
  let file = jsonFileName(name, name);
  for (let n = 2; taken.has(file); n++) file = jsonFileName(`${name} (${n})`, name);
  const id = await saveToCloud(new File([text], file, { type: "application/json" }));
  if (id === null) throw new CloudError(connect);
  await api.post("/api/media/json-kind", { asset_id: id, kind });
  return id;
}

/** The system saved by the browser as a file. */
export const downloadSystem = (d: Draft) => downloadFile(asFile(d));
export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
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

/** Another's public system copied into your library: the copy's id when it's known, and the system. */
export async function cloneSystem(a: LibItem): Promise<{ copy: number | null; file: ReadSystem }> {
  const { file, text } = await readLibrarySystem(a);
  return { copy: await cloneFile(a, text, t("systemShop.connectCloud")), file };
}

/**
 * Another's public file copied into your library (one in their cloud is copied into yours first). The copy's id when it's known
 * (a link's copy, or one cloned before, isn't).
 */
export async function cloneFile(a: LibItem, text: string, connect: string): Promise<number | null> {
  const r = await api.post<{ needsCopy?: boolean }>("/api/media/clone", { asset_id: a.asset_id });
  if (!r.needsCopy) return null;
  if (!(await cloudProvider())) throw new CloudError(connect);
  const copy = await saveToCloud(new File([text], nameOf(a), { type: "application/json" }));
  if (copy === null) throw new CloudError(connect);
  await api.post("/api/media/clone", { asset_id: a.asset_id, copy });
  return copy;
}
