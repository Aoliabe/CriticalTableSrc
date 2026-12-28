// libCache.ts — pictures from your library (character portraits) kept in this browser's IndexedDB,
// so they show instantly and aren't fetched from Google Drive / OneDrive every time. Same store
// the table uses for map and token images; entries are keyed "lib:<asset id>".
import { monsterIn, readBestiary } from "@criticaltable/shared";
import { getAsset, putAsset } from "./assetStore";
import { t } from "../i18n/i18n";

export const libPreview = (assetId: number) => `/api/media/asset/${assetId}/preview`;
/** A file of your character's sheet; of a bestiary, only its monster. */
export const ownSheetUrl = (character: number, f: { id: number; part?: string | null }) => (f.part ? `/api/characters/${character}/files/${f.id}` : libPreview(f.id));
const key = (id: number) => `lib:${id}`;
const blobs = new Map<number, Promise<Blob>>();
const urls = new Map<number, Promise<string>>();

/** The file itself: from this browser if it's here, otherwise downloaded once and kept. */
export function libBlob(id: number): Promise<Blob> {
  let p = blobs.get(id);
  if (!p) {
    p = (async () => {
      try { const b = await getAsset(key(id)); if (b) return b; } catch { /* no IndexedDB: just download */ }
      const r = await fetch(libPreview(id));
      if (!r.ok) throw new Error(t("files.couldnTLoadPicture"));
      const b = await r.blob();
      try { await putAsset(key(id), b); } catch { /* full or blocked: fine */ }
      return b;
    })();
    p.catch(() => blobs.delete(id));      // a failure isn't remembered: try again next time
    blobs.set(id, p);
  }
  return p;
}

/**
 * A library file's text, fresh from `url` (the server); when the server can't give it (a file kept only in its owner's browser,
 * no cloud linked), the copy in this browser. `part`, `partId`: that monster's sheet, of a bestiary (what `url` gives by itself).
 */
export async function libText(id: number, url: string = libPreview(id), part?: string | null, partId?: string | null): Promise<string> {
  try {
    const r = await fetch(url, { cache: "no-store", credentials: "include" });
    if (r.ok) return await r.text();
  } catch { /* offline: this browser's copy */ }
  const b = await getAsset(key(id)).catch(() => undefined);
  if (!b) throw new Error(t("sheets.couldNotOpen"));
  if (!part) return b.text();
  const monster = monsterIn(readBestiary(await b.text())?.monsters ?? [], part, partId);
  if (!monster) throw new Error(t("sheets.couldNotOpen"));
  return JSON.stringify(monster.sheet);
}

/** What `open` makes of the file at `url`; when the server can't give it, as in libText, of the copy in this browser. */
export async function openLib<T>(id: number, url: string, open: (url: string) => Promise<T>): Promise<T> {
  try { return await open(url); } catch (err) {
    const b = await getAsset(key(id)).catch(() => undefined);
    if (!b) throw err;
    const here = URL.createObjectURL(b);
    try { return await open(here); } finally { URL.revokeObjectURL(here); }
  }
}

/** A URL to show it with (one per picture, reused). */
export function libUrl(id: number): Promise<string> {
  let p = urls.get(id);
  if (!p) {
    p = libBlob(id).then(b => URL.createObjectURL(b));
    p.catch(() => urls.delete(id));
    urls.set(id, p);
  }
  return p;
}

/** Shows library picture `id` in `img`; `onFail` runs if it can't be loaded. */
export function showLib(img: HTMLImageElement, id: number, onFail: () => void) {
  libUrl(id).then(u => { img.src = u; }, onFail);
  img.onerror = onFail;
}

/** As a File (e.g. to put on a token). */
export async function libFile(id: number, name: string): Promise<File> {
  const b = await libBlob(id);
  return new File([b], `${name}.${(b.type.split("/")[1] || "png").replace("jpeg", "jpg")}`, { type: b.type });
}
