// files.ts — the bestiary being made and where it lives: your Google Drive or OneDrive (through your library), a file on the
// computer, or the shelf (those others made public). The saving is the system workshop's.
import { BESTIARY, BESTIARY_FORMAT, cleanMonsters, gameLists, readBestiary, readSystemFile, tokenSizes, withGame, type ActionRules, type Bestiary, type Monster, type SystemModel } from "@criticaltable/shared";
import { t } from "../i18n/i18n";
import { ownBestiary } from "../shared/bestiaryFile";
import { libText } from "../shared/libCache";
import { nameOf, type LibItem } from "../shared/library";
import { SHEET_FORMAT } from "../shared/sheet/json";
import { NO_ORIGIN, type Origin } from "../systemWorkshopSrc/draft";
import { cloneFile, downloadFile, jsonFileName, saveJsonFile } from "../systemWorkshopSrc/files";

/** `rules`: the system file (of the maker's library) its sheets are filled in with. */
export type Draft = Pick<Bestiary, "name" | "system" | "monsters"> & { rules?: { assetId: number; title: string } };
export { NO_ORIGIN, type Origin };

export const emptyDraft = (): Draft => ({ name: "", system: "", monsters: [] });
export const fromBestiary = (b: Bestiary): Draft => ({ name: b.name, system: b.system, monsters: b.monsters });

/** What was left in this browser, checked as any file. */
export function keptDraft(d: Draft | undefined): Draft | null {
  if (!d || !Array.isArray(d.monsters)) return null;
  const rules = typeof d.rules?.assetId === "number" ? { assetId: d.rules.assetId, title: String(d.rules.title ?? "") } : undefined;
  return { name: String(d.name ?? ""), system: String(d.system ?? ""), monsters: cleanMonsters(d.monsters), ...(rules ? { rules } : {}) };
}

function asFile(d: Draft): File {
  const name = d.name.trim() || t("bestiaryShop.fileName");
  const file: Bestiary = { format: BESTIARY_FORMAT, version: 1, name, system: d.system, monsters: d.monsters };
  const out = new File([JSON.stringify(file)], jsonFileName(name, t("bestiaryShop.fileName")), { type: "application/json" });
  if (out.size > BESTIARY.bytes) throw new Error(t("bestiaryShop.tooBig"));
  return out;
}
export const saveBestiary = async (d: Draft, origin: Origin) => saveJsonFile(asFile(d), origin, "bestiary", t("bestiaryShop.connectCloud"));
export const downloadBestiary = (d: Draft) => downloadFile(asFile(d));

export const readLibraryBestiary = (a: Pick<LibItem, "asset_id" | "title">) => ownBestiary(a.asset_id, a.title ?? "");
export async function readBestiaryFile(file: File): Promise<Bestiary> {
  const b = readBestiary(await file.text(), file.name);
  if (!b) throw new Error(t("bestiary.notOne"));
  return b;
}
export async function cloneBestiary(a: LibItem): Promise<{ copy: number | null; file: Bestiary }> {
  const file = await readLibraryBestiary(a);
  return { copy: await cloneFile(a, await libText(a.asset_id), t("bestiaryShop.connectCloud")), file };
}

/** What a monster's sheet is made with: the game's rules, its model sheets (monsters' first) and its sizes, when it names them. */
export type Game = { name: string; rules: ActionRules; models: SystemModel[]; sizes: string[] | null };
export async function readGame(assetId: number, title: string): Promise<Game> {
  const file = readSystemFile(await libText(assetId), title);
  if (!file) throw new Error(t("systems.notSystemFile"));
  const rules = file.actions ?? { lists: [], kinds: [], library: [] }, forMonsters = (m: SystemModel) => (m.for.includes("monster") ? 0 : 1);
  return {
    name: file.name || title.replace(/\.json$/i, ""),
    rules: withGame(rules, gameLists(file.targets, file.resources, file.effects)),
    models: [...(file.models ?? [])].sort((a, b) => forMonsters(a) - forMonsters(b)),
    sizes: tokenSizes(rules)?.map(s => s.name) ?? null,
  };
}

/** The monsters `more` adds to those there; a name that's taken gets a number after it. */
export const withMore = (there: readonly Monster[], more: readonly unknown[]): Monster[] => cleanMonsters([...there, ...more]).slice(there.length);

/** The monsters of files: a sheet is one, a bestiary has many. `failed`: the names of those that are neither. */
export async function monstersIn(files: readonly File[]): Promise<{ found: unknown[]; failed: string[] }> {
  const found: unknown[] = [], failed: string[] = [];
  for (const f of files) {
    const text = await f.text(), more = readBestiary(text, f.name)?.monsters;
    let sheet: any;
    if (!more) try { sheet = JSON.parse(text); } catch { /* neither */ }
    if (more) found.push(...more);
    else if (sheet?.format === SHEET_FORMAT && Array.isArray(sheet.sections)) found.push({ name: sheet.name || f.name.replace(/\.[^.]+$/, ""), sheet });
    else failed.push(f.name);
  }
  return { found, failed };
}
