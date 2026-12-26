// shadow.ts — a character file a table's converter made a sheet of (a Roll20 export), kept beside the character so that its
// owner's profile shows the sheet too. Saved when the owner opens it at a table, or converts it in My characters.
import type { SheetShadow } from "@criticaltable/shared";
import { api } from "../api";
import type { Converted } from "./convert";

const url = (character: number, asset: number) => `/api/character-shadows/${character}/${asset}`;
/** what was last kept from this page: opening the same sheet again sends nothing */
const kept = new Map<string, string>();

export const shadowOf = async (character: number, asset: number): Promise<SheetShadow | null> =>
  (await api.get<{ shadow: SheetShadow | null }>(url(character, asset))).shadow;

/** Nothing to keep for a sheet that needed no converter. The sheet is on the screen anyway: a failure is only noted. */
export async function keepShadow(character: number, asset: number, { by, json }: Converted) {
  if (by === undefined || json === undefined) return;
  const at = url(character, asset);
  if (kept.get(at) === json) return;
  try { await api.post(at, { sheet: json, by }); kept.set(at, json); }
  catch (err) { console.warn("Keeping the converted sheet:", err); }
}
