// effectsFile.ts — the master's effects book (shared/effectsBook.ts), read from and written to the JSON file in their own Google Drive
// or OneDrive. The file is made the first time there's something to keep in it; from then on it's written over, keeping its library id.
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { runsTable } from "@criticaltable/shared";
import { CloudError, cloudProvider, overwriteInCloud, saveToCloud, type Provider } from "../../../shared/cloudSave";
import { addRollables, cleanBook, emptyBook, mergeBooks, sameEffect, type Book } from "../../../shared/effectsBook";
import { libPreview } from "../../../shared/libCache";
import { myLibrary, type LibItem } from "../../../shared/library";
import { table } from "../../store/tableStore";
import { shareEffects } from "../../store/actions";
import { t } from "../../../i18n/i18n";

export const FILE_NAME = "CriticalTable effects.json";
const REMEMBER = "effectsFile";

type State = { book: Book | null; loading: boolean; error: string | null; file: LibItem | null };
export const effects = createStore<State>(() => ({ book: null, loading: false, error: null, file: null }));
export const useEffects = <T>(pick: (s: State) => T): T => useStore(effects, pick);

const remembered = () => { try { return Number(localStorage.getItem(`${REMEMBER}:${localStorage.getItem("ownerId")}`)) || 0; } catch { return 0; } };
const remember = (id: number) => { try { localStorage.setItem(`${REMEMBER}:${localStorage.getItem("ownerId")}`, String(id)); } catch { /* fine */ } };

/** A JSON file of the library, as it is now in its cloud (not the browser's copy). */
export async function readBook(assetId: number): Promise<Book | null> {
  const r = await fetch(libPreview(assetId), { cache: "no-store" });
  if (!r.ok) throw new Error(t("effects.couldNotRead"));
  return cleanBook(await r.json().catch(() => null));
}

let loading: Promise<Book> | null = null;
/** The book, read once per page. */
export function loadBook(): Promise<Book> {
  const now = effects.getState().book;
  if (now) return Promise.resolve(now);
  if (!loading) {
    effects.setState({ loading: true, error: null });
    loading = (async () => {
      const mine = (await myLibrary()).filter(a => a.file_type === "json" && (a.provider === "google" || a.provider === "onedrive"));
      const file = mine.find(a => a.asset_id === remembered()) ?? mine.find(a => a.title === FILE_NAME) ?? null;
      const book = (file && await readBook(file.asset_id)) || emptyBook();
      effects.setState({ book: addRollables(book, pending.splice(0)), file, loading: false });
      share(book, book);
      return effects.getState().book!;
    })().catch(err => {
      loading = null;
      effects.setState({ loading: false, error: (err as Error).message || t("effects.couldNotRead") });
      throw err;
    });
  }
  return loading;
}

let writing: Promise<void> = Promise.resolve();
/** Keeps `book` in the master's cloud, and shows it once it's there. Throws a readable message. */
export function saveBook(book: Book): Promise<void> {
  const write = writing.then(async () => {
    const file = effects.getState().file;
    const blob = new File([JSON.stringify(book, null, 1)], FILE_NAME, { type: "application/json" });
    if (file) await overwriteInCloud(file.provider as Provider, file.link, blob);
    else {
      if (!await cloudProvider()) throw new CloudError(t("effects.connectCloud"));
      const id = await saveToCloud(blob);
      if (!id) throw new CloudError(t("effects.connectCloud"));
      remember(id);
      effects.setState({ file: (await myLibrary()).find(a => a.asset_id === id) ?? null });
    }
    const was = effects.getState().book;
    effects.setState({ book });
    share(book, was);
  });
  writing = write.catch(() => undefined);
  return write;
}

/** Another effects file brought into the master's own. */
export async function importBook(assetId: number): Promise<number> {
  const mine = await loadBook();
  if (effects.getState().file?.asset_id === assetId) return 0;
  const other = await readBook(assetId);
  if (!other) throw new Error(t("effects.notEffectsFile"));
  const merged = mergeBooks(mine, other);
  await saveBook(merged);
  return merged.effects.length - mine.effects.length;
}

/** The table gets the book's effects (and loses those `was` had and `book` hasn't), when they're not there as they are. */
function share(book: Book, was: Book | null) {
  const s = table.getState();
  if (!runsTable(s.role) || !s.sessionId) return;
  const names = new Set(book.effects.map(e => e.name.toLowerCase()));
  const drop = (was?.effects ?? []).map(e => e.name).filter(n => !names.has(n.toLowerCase()));
  const put = book.effects.map(({ id: _id, ...e }) => e);
  const there = new Map(s.system.effects.map(e => [e.name.toLowerCase(), e]));
  const same = !drop.some(n => there.has(n.toLowerCase())) && put.every(e => { const x = there.get(e.name.toLowerCase()); return !!x && sameEffect(x, e); });
  if (!same) shareEffects(put, drop).catch(err => console.warn("The table's effects:", err));
}

// ------------------------------------------------------------------ what the sheets show
const pending: string[] = [];
let timer = 0;
/** A sheet the master opened shows these rollables: they're kept in the book (a few seconds later, all at once). */
export function noteRollables(names: string[]) {
  if (!runsTable(table.getState().role) || !names.length || !localStorage.getItem("ownerId")) return;
  pending.push(...names);
  clearTimeout(timer);
  timer = window.setTimeout(() => void keepPending(), 3000);
}

async function keepPending() {
  try {
    const book = await loadBook();
    const more = addRollables(book, pending.splice(0));
    if (more !== book && await cloudProvider()) await saveBook(more);
    else effects.setState({ book: more });
  } catch (err) {
    console.warn("The effects file:", err);
  }
}
