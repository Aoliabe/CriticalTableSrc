// currentSheet.ts — which of a character's sheets is the one in use here: the one last shown in its window (remembered in this
// browser, per table), or else the newest. Its window opens on it, and rolls and token values look in it before the others.
import { table } from "../../store/tableStore";

type File = { id: number; type: string };
const isSheet = (f: File) => f.type === "pdf" || f.type === "json";
const key = (character: number) => `sheetShown:${table.getState().sessionId}:${character}`;

function remembered(character: number): number | null {
  try { return Number(localStorage.getItem(key(character))) || null; } catch { return null; }
}

/** The sheet was picked in its window. */
export function showSheet(character: number, asset: number) {
  try { localStorage.setItem(key(character), String(asset)); } catch { /* private mode: only for this time */ }
}

/** The file in use: the one shown last, or else the newest sheet (the newest file, when none is a PDF or JSON). */
export function currentSheet<F extends File>(character: number, files: F[]): F | undefined {
  const shown = remembered(character);
  return files.find(f => f.id === shown) ?? files.filter(isSheet).at(-1) ?? files.at(-1);
}

/** The character's files, the one in use first. */
export function inUseFirst<F extends File>(character: number, files: F[]): F[] {
  const first = currentSheet(character, files);
  return first ? [first, ...files.filter(f => f !== first)] : files;
}
