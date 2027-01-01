// files.ts — where the workshop's sheets live: the maker's Google Drive or OneDrive (through their library), a file on the
// computer, or the shelf (sheets others made public, cloned into your own cloud). Saved sheets are marked "sheet" in the library,
// so the shelf can list them once they're public.
import type { ActionRules } from "@criticaltable/shared";
import { api } from "../shared/api";
import { CloudError, cloudProvider, overwriteInCloud, saveToCloud, type Provider } from "../shared/cloudSave";
import { readGame } from "../shared/game";
import { libText } from "../shared/libCache";
import { isScript, myLibrary, nameOf, type LibItem } from "../shared/library";
import { cleanSheet, parseSheetJson, type JsonSheet } from "../shared/sheet/json";
import { t } from "../i18n/i18n";
import { sheetWarnings } from "../shared/sheet/warnings";
import { fromSheet, toRaw, type Draft } from "./draft";

/** Where the sheet in the workshop came from: one of your library's files (saved over), or none yet. */
export type Origin = { assetId: number | null; shared: boolean };

const IN_CLOUD = (a: LibItem) => a.provider === "google" || a.provider === "onedrive";
/** A name a file can have in any cloud. */
export const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || t("workshop.fileName")}.json`;

/** The sheet as the tables read it; throws what to tell the maker when it can't be one yet. */
export function sheetOf(d: Draft): JsonSheet {
  if (!d.name.trim()) throw new Error(t("workshop.nameIt"));
  return cleanSheet(toRaw(d));
}
const fileOf = (d: Draft) => { sheetOf(d); return new File([JSON.stringify(toRaw(d), null, 1)], fileName(d.name), { type: "application/json" }); };

/**
 * Keeps the sheet in your cloud: over the file it came from (renamed with the sheet), else over one of the same name, else as a
 * new file. Marks it a sheet; `shared` makes it public (on the shelf), and unticked takes a public one back to private. Its id.
 */
export async function saveSheet(d: Draft, origin: Origin): Promise<number> {
  const file = fileOf(d);
  const mine = (await myLibrary()).filter(a => a.file_type === "json" && IN_CLOUD(a));
  const there = mine.find(a => a.asset_id === origin.assetId) ?? mine.find(a => a.title === file.name);
  let id: number;
  if (there) {
    await overwriteInCloud(there.provider as Provider, there.link, file);
    if (there.title !== file.name) await api.post("/api/media/rename", { asset_id: there.asset_id, title: file.name });
    id = there.asset_id;
  } else {
    if (!await cloudProvider()) throw new CloudError(t("workshop.connectCloud"));
    const saved = await saveToCloud(file);
    if (saved === null) throw new CloudError(t("workshop.connectCloud"));
    id = saved;
  }
  await api.post("/api/media/json-kind", { asset_id: id, kind: "sheet" });
  const rule = origin.shared ? "all" : there?.share_rule === "all" ? "private" : null;
  if (rule && rule !== there?.share_rule) await api.post("/api/media/updateShareRule", { asset_id: id, share_rule: rule });
  return id;
}

/** The sheet saved by the browser as a file. */
export function downloadSheet(d: Draft) {
  const file = fileOf(d), url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The action kinds and lists of a system in your library, for the sheet's sections and columns; throws when it isn't a system. */
export const readLibraryRules = async (assetId: number, title = ""): Promise<ActionRules> => (await readGame(assetId, title)).rules;

/** The JSON files of your library that may be sheets (not converter scripts). */
export const myJsonFiles = async () => (await myLibrary()).filter(a => a.file_type === "json" && !isScript(nameOf(a)));

/** A library file's sheet; throws what to tell people when it isn't one. */
export async function readLibrarySheet(assetId: number): Promise<{ sheet: JsonSheet; text: string }> {
  const text = await libText(assetId);
  return { sheet: readSheet(text), text };
}

/** A sheet's text read; throws what to tell people when it isn't one. */
export function readSheet(text: string): JsonSheet {
  try { return parseSheetJson(text); } catch { throw new Error(t("workshop.notSheet")); }
}

/** A sheet's text to edit, with what wasn't read of it. */
export function draftFrom(text: string): Draft {
  const draft = fromSheet(readSheet(text)), unread = sheetWarnings(text);
  return unread.length ? { ...draft, unread } : draft;
}

/**
 * Another's public sheet copied into your library (a file in their cloud is copied into yours first). The copy's id when it's
 * known (a link's copy, or one cloned before, isn't), and the sheet.
 */
export async function cloneSheet(a: LibItem): Promise<{ copy: number | null; sheet: JsonSheet; already: boolean }> {
  const { sheet, text } = await readLibrarySheet(a.asset_id);
  const r = await api.post<{ needsCopy?: boolean; already?: boolean }>("/api/media/clone", { asset_id: a.asset_id });
  if (!r.needsCopy) return { copy: null, sheet, already: !!r.already };
  if (!(await cloudProvider())) throw new CloudError(t("workshop.connectCloud"));
  const copy = await saveToCloud(new File([text], nameOf(a), { type: "application/json" }));
  if (copy === null) throw new CloudError(t("workshop.connectCloud"));
  await api.post("/api/media/clone", { asset_id: a.asset_id, copy });
  return { copy, sheet, already: false };
}
