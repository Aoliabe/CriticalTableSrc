// madeSheet.ts — the sheet a converter made of a PDF, kept as a file of its own: into your library (your cloud, or this browser
// with none linked) and onto the character, beside the PDF.
import type { Character } from "@criticaltable/shared";
import { t } from "../../i18n/i18n";
import { api } from "../api";
import { saveToCloudOnce } from "../cloudSave";
import { toast } from "../notice";
import type { Converted } from "./convert";

/** The character with its new file, and that file's id. */
export async function addMadeSheet(character: number, name: string, { sheet, json }: Converted): Promise<{ character: Character; id: number }> {
  const title = `${name || sheet.name}`.replace(/[\\/:*?"<>|]+/g, " ").trim();
  const id = await saveToCloudOnce(new File([JSON.stringify(JSON.parse(json!), null, 2)], `${title}.json`, { type: "application/json" }));
  if (id === null) throw new Error(t("sheets.saveNeedsCloud"));
  const { character: c } = await api.post<{ character: Character }>(`/api/characters/${character}/files`, { asset: id });
  toast(t("convert.made"), "ok");
  return { character: c, id };
}
