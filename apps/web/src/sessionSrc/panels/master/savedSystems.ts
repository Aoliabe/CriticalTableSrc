// savedSystems.ts — a table's rules as a file (packages/shared systemFile.ts): kept in the master's Google Drive or OneDrive under
// the name they gave it, downloaded, or read from a file dropped, picked from the library, the clouds or a link, and set on the table.
import { LIMITS, SYSTEM_FILE_BYTES, matchResources, readSystemFile, systemFile, systemOf, withEffects, type ReadSystem, type SystemFile } from "@criticaltable/shared";
import { CloudError, cloudProvider, overwriteInCloud, saveToCloud, type Provider } from "../../../shared/cloudSave";
import { libPreview } from "../../../shared/libCache";
import { myLibrary } from "../../../shared/library";
import { chooseSystem, saveResources, setEffects } from "../../store/actions";
import { table } from "../../store/tableStore";
import { t } from "../../../i18n/i18n";

/** A name a file can have in any cloud. */
const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || t("systems.fileName")}.json`;
const asText = (file: SystemFile) => JSON.stringify(file, null, 1);

/** The table's rules as they are now, under `name`. */
const current = (name: string) => { const s = table.getState(); return systemFile(name, s.system, s.resources); };

/** Keeps the table's rules in the master's cloud as "<name>.json" (written over when it's there already); the table takes the name. */
export async function saveSystem(rawName: string): Promise<void> {
  const name = rawName.replace(/\s+/g, " ").trim().slice(0, LIMITS.systemName);
  if (!name) throw new Error(t("systems.nameIt"));
  const file = new File([asText(current(name))], fileName(name), { type: "application/json" });
  const there = (await myLibrary()).find(a => a.file_type === "json" && (a.provider === "google" || a.provider === "onedrive") && a.title === file.name);
  if (there) await overwriteInCloud(there.provider as Provider, there.link, file);
  else {
    if (!await cloudProvider() || !await saveToCloud(file)) throw new CloudError(t("systems.connectCloud"));
  }
  const s = table.getState().system;
  if (s.name !== name) chooseSystem({ ...s, name });
}

/** The table's rules, saved by the browser as a file. */
export function exportSystem(rawName: string) {
  const name = rawName.replace(/\s+/g, " ").trim().slice(0, LIMITS.systemName);
  const url = URL.createObjectURL(new Blob([asText(current(name))], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName(name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A file from the computer (.json or .txt). Throws what to tell people. */
export async function readDropped(file: File): Promise<ReadSystem> {
  if (file.size > SYSTEM_FILE_BYTES) throw new Error(t("systems.notSystemFile"));
  const read = readSystemFile(await file.text(), file.name);
  if (!read) throw new Error(t("systems.notSystemFile"));
  return read;
}

/** A file of the library (or just brought in from a cloud or a link). Throws what to tell people. */
export async function readFromLibrary(assetId: number, title: string): Promise<ReadSystem> {
  const r = await fetch(libPreview(assetId), { cache: "no-store" });
  if (!r.ok) throw new Error(t("systems.couldNotRead"));
  const read = readSystemFile(await r.text(), title);
  if (!read) throw new Error(t("systems.notSystemFile"));
  return read;
}

/**
 * The table plays by `file` from now on: the rules it has (those it leaves out stay as they are) and its name. `replace`: its
 * resources, effects and converters, when it has any, take the place of the table's; else they're added (one of the same name
 * takes the file's). Resources of the same name keep their values on tokens.
 */
export async function applySystem(file: ReadSystem, replace = true): Promise<void> {
  const s = table.getState();
  const base = replace ? { ...s.system, effects: [], converters: file.converters?.length ? [] : s.system.converters } : s.system;
  chooseSystem({ ...systemOf(file, base), effects: s.system.effects });
  if (file.resources.length) {
    const named = new Set(file.resources.map(r => r.name.toLowerCase()));
    const kept = replace ? [] : s.resources.filter(r => !named.has(r.name.toLowerCase()));
    await saveResources([...kept, ...matchResources(s.resources, file.resources, file.given.resources)].slice(0, LIMITS.resources));
  }
  if (file.effects.length) await setEffects(replace ? file.effects : withEffects(s.system.effects, file.effects));
}
