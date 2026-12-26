// draft.ts — a system as the system workshop edits it: the rules (shared System), the resources tokens track, the model sheets and
// the macros carried inside the file. Kept in the browser until it's saved; `fileOf` turns it into the system file the tables read
// (packages/shared systemFile.ts, docs/system-file.md), `fromFile` reads one back. Nothing here knows a table.
import {
  DEFAULT_SYSTEM, cleanSystem, cleanSystemMacros, cleanSystemModels, systemFile, systemOf, type ReadSystem, type Resource, type ResourceDraft, type System,
  type SystemFile, type SystemMacro, type SystemModel,
} from "@criticaltable/shared";
import { t } from "../i18n/i18n";

/** Where the system came from: one of your library's files (saved over), or none yet; `shared`: on the shelf. */
export type Origin = { assetId: number | null; shared: boolean };
export type Draft = { system: System; resources: Resource[]; models: SystemModel[]; macros: SystemMacro[] };

export const emptyDraft = (): Draft => ({ system: { ...DEFAULT_SYSTEM }, resources: [], models: [], macros: [] });
export const NO_ORIGIN: Origin = { assetId: null, shared: false };

/** Resources with ids of the workshop's own (a file's have none): the ones kept, new ones after them. */
export function withIds(list: ResourceDraft[], had: Resource[]): Resource[] {
  let next = Math.max(0, ...had.map(r => r.id));
  return list.map(r => ({ ...r, id: r.id && had.some(h => h.id === r.id) ? r.id : ++next }));
}

/** A file read in (from the library, the computer or the shelf), as a draft. */
export function fromFile(file: ReadSystem | SystemFile): Draft {
  const system = cleanSystem({ ...systemOf(file, DEFAULT_SYSTEM), name: file.name });
  return { system, resources: withIds(file.resources, []), models: cleanSystemModels(file.models ?? []), macros: cleanSystemMacros(file.macros) };
}

/** The draft as the file the tables read. Throws what to tell the maker when it can't be one yet. */
export function fileOf(d: Draft): SystemFile {
  if (!d.system.name.trim()) throw new Error(t("systemShop.nameIt"));
  return systemFile(d.system.name, d.system, d.resources, d.models, d.macros);
}

/** A draft kept by the browser, checked again (an older page may have kept less). */
export function keptDraft(raw: unknown): Draft | null {
  const d = raw as Partial<Draft> | null;
  if (!d?.system || !Array.isArray(d.resources)) return null;
  return { system: cleanSystem(d.system), resources: withIds(d.resources, []), models: cleanSystemModels(d.models ?? []), macros: cleanSystemMacros(d.macros) };
}
