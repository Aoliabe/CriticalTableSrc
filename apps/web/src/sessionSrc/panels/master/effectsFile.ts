// effectsFile.ts — an effects file (shared/effectsBook.ts) in the master's library, read so its effects can be brought into a table.
import { cleanBook, type Book } from "../../../shared/effectsBook";
import { libPreview } from "../../../shared/libCache";
import { t } from "../../../i18n/i18n";

/** A JSON file of the library, as it is now in its cloud (not the browser's copy); null when it isn't an effects file. */
export async function readBook(assetId: number): Promise<Book | null> {
  const r = await fetch(libPreview(assetId), { cache: "no-store" });
  if (!r.ok) throw new Error(t("effects.couldNotRead"));
  return cleanBook(await r.json().catch(() => null));
}
