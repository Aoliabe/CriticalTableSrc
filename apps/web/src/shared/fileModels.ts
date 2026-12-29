// fileModels.ts — the model sheets a system file carries, kept in the cloud of who loads it, so the table can start sheets from them:
// used by the table's System tab and by the Manage window of a session.
import type { ReadSystem, SheetModels, SystemModel } from "@criticaltable/shared";
import { saveToCloud } from "./cloudSave";
import { libText } from "./libCache";
import { myLibrary } from "./library";

/** A model sheet the file carries, in your cloud: the one there of the same name when it's the same sheet. Null: no cloud. */
async function keptModel(m: SystemModel): Promise<number | null> {
  const name = /\.json$/i.test(m.title) ? m.title : `${m.title}.json`, text = JSON.stringify(m.sheet, null, 2);
  for (const a of (await myLibrary()).filter(a => a.file_type === "json" && a.title === name)) {
    try { if (JSON.stringify(JSON.parse(await libText(a.asset_id)), null, 2) === text) return a.asset_id; } catch { /* another file of that name */ }
  }
  return saveToCloud(new File([text], name, { type: "application/json" }));
}

/** The table's model sheets once a file's are kept: theirs for the kinds they're for. Null: no cloud to keep them in. */
export async function withFileModels(file: Pick<ReadSystem, "models">, models: SheetModels): Promise<SheetModels | null> {
  const next = { ...models };
  for (const m of file.models ?? []) {
    const id = await keptModel(m);
    if (!id) return null;
    for (const k of m.for) next[k] = { asset: id, title: /\.json$/i.test(m.title) ? m.title : `${m.title}.json`, type: "json" };
  }
  return next;
}
