// systemRead.ts — a system file read in: dropped from the computer, or from the library (packages/shared systemFile.ts). Nothing
// of a table here: the system workshop reads files the same way.
import { SYSTEM_FILE_BYTES, readSystemFile, type ReadSystem } from "@criticaltable/shared";
import { libPreview } from "../../../shared/libCache";
import { t } from "../../../i18n/i18n";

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
