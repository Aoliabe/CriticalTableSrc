// savedSystems.ts — a table's rules as a file (packages/shared systemFile.ts): kept in the master's Google Drive or OneDrive under
// the name they gave it, downloaded, or read from a file dropped, picked from the library, the clouds or a link, and set on the table.
import { LIMITS, TOKEN_KINDS, matchResources, systemFile, systemOf, withEffects, type Macro, type ReadSystem, type SheetModels, type SystemFile, type SystemModel } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { CloudError, cloudProvider, overwriteInCloud, saveToCloud, type Provider } from "../../../shared/cloudSave";
import { libText } from "../../../shared/libCache";
import { myLibrary } from "../../../shared/library";
import { chooseSystem, saveResources, setEffects } from "../../store/actions";
import { table } from "../../store/tableStore";
import { t } from "../../../i18n/i18n";

export { readDropped, readFromLibrary } from "./systemRead";

/** A name a file can have in any cloud. */
const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || t("systems.fileName")}.json`;
const asText = (file: SystemFile) => JSON.stringify(file, null, 1);

/** The table's JSON model sheets, read from where they're kept, to carry in its file (a PDF stays out; one that can't be read too). */
export async function modelsInFile(models: SheetModels): Promise<SystemModel[]> {
  const out: SystemModel[] = [], seen = new Set<number>();
  for (const k of TOKEN_KINDS) {
    const m = models[k];
    if (!m || m.type !== "json" || seen.has(m.asset)) continue;
    seen.add(m.asset);
    try {
      out.push({ title: m.title, for: TOKEN_KINDS.filter(x => models[x]?.asset === m.asset), sheet: JSON.parse(await libText(m.asset)) });
    } catch { /* not there any more: the file goes without it */ }
  }
  return out;
}

const macrosUrl = () => `/api/session-macros/${encodeURIComponent(table.getState().sessionId)}`;

/** The table's rules as they are now, under `name`, with its model sheets and shared macros inside. */
async function current(name: string) {
  const s = table.getState(), { macros } = await api.get<{ macros: Macro[] }>(macrosUrl());
  return systemFile(name, s.system, s.resources, await modelsInFile(s.system.models), macros.filter(m => m.shared));
}

/** A model sheet the file carries, in the master's cloud: the one there of the same name when it's the same sheet. Null: no cloud. */
async function keptModel(m: SystemModel): Promise<number | null> {
  const name = /\.json$/i.test(m.title) ? m.title : `${m.title}.json`, text = JSON.stringify(m.sheet, null, 2);
  for (const a of (await myLibrary()).filter(a => a.file_type === "json" && a.title === name)) {
    try { if (JSON.stringify(JSON.parse(await libText(a.asset_id)), null, 2) === text) return a.asset_id; } catch { /* another file of that name */ }
  }
  return saveToCloud(new File([text], name, { type: "application/json" }));
}

/** The table's model sheets once a file's are kept: theirs for the kinds they're for. Null: no cloud to keep them in. */
async function withFileModels(file: ReadSystem, models: SheetModels): Promise<SheetModels | null> {
  const next = { ...models };
  for (const m of file.models ?? []) {
    const id = await keptModel(m);
    if (!id) return null;
    for (const k of m.for) next[k] = { asset: id, title: /\.json$/i.test(m.title) ? m.title : `${m.title}.json`, type: "json" };
  }
  return next;
}

/** Keeps the table's rules in the master's cloud as "<name>.json" (written over when it's there already); the table takes the name. */
export async function saveSystem(rawName: string): Promise<void> {
  const name = rawName.replace(/\s+/g, " ").trim().slice(0, LIMITS.systemName);
  if (!name) throw new Error(t("systems.nameIt"));
  const file = new File([asText(await current(name))], fileName(name), { type: "application/json" });
  const there = (await myLibrary()).find(a => a.file_type === "json" && (a.provider === "google" || a.provider === "onedrive") && a.title === file.name);
  if (there) await overwriteInCloud(there.provider as Provider, there.link, file);
  else {
    if (!await cloudProvider() || !await saveToCloud(file)) throw new CloudError(t("systems.connectCloud"));
  }
  const s = table.getState().system;
  if (s.name !== name) chooseSystem({ ...s, name });
}

/** The table's rules, saved by the browser as a file. */
export async function exportSystem(rawName: string) {
  const name = rawName.replace(/\s+/g, " ").trim().slice(0, LIMITS.systemName);
  const url = URL.createObjectURL(new Blob([asText(await current(name))], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName(name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The table plays by `file` from now on: the rules it has (those it leaves out stay as they are) and its name. `replace`: its
 * resources, effects, holds and converters, when it has any, take the place of the table's; else they're added (one of the same name
 * takes the file's). Resources of the same name keep their values on tokens. Its model sheets are kept in the master's cloud and
 * used for the kinds they're for. Its macros are shared with the table, but for those whose name it has already. False when there's no cloud to keep them in (the rest is loaded).
 */
export async function applySystem(file: ReadSystem, replace = true): Promise<boolean> {
  const s = table.getState();
  const models = file.models?.length ? await withFileModels(file, s.system.models) : s.system.models;
  const base = replace ? { ...s.system, effects: [], holds: file.holds?.length ? [] : s.system.holds, converters: file.converters?.length ? [] : s.system.converters } : s.system;
  chooseSystem({ ...systemOf(file, base), effects: s.system.effects, models: models ?? s.system.models });
  if (file.resources.length) {
    const named = new Set(file.resources.map(r => r.name.toLowerCase()));
    const kept = replace ? [] : s.resources.filter(r => !named.has(r.name.toLowerCase()));
    await saveResources([...kept, ...matchResources(s.resources, file.resources, file.given.resources)].slice(0, LIMITS.resources));
  }
  if (file.effects.length) await setEffects(replace ? file.effects : withEffects(s.system.effects, file.effects));
  if (file.macros?.length) await api.post(`${macrosUrl()}/system`, { macros: file.macros });
  return models !== null;
}
