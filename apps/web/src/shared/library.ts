// library.ts — the files people keep in their library.
import { MUSIC_ENDINGS, isYoutubeId, musicType } from "@criticaltable/shared";
import { api } from "./api";
import { getFileExtension } from "./filetype";
import { locale, t } from "../i18n/i18n";

export type Kind = "pdf" | "image" | "video" | "audio" | "json";
export type LibItem = {
  asset_id: number; title: string | null; link: string; file_type: string; provider?: string; file_extension?: string | null;
  share_rule?: string; display_name?: string; created_at?: string;
  /** what a JSON file is, when it was said */
  json_kind?: JsonKind | null;
  /** a shared list's row that is your own (the public list shows yours too) */
  mine?: boolean;
  /** your own library only: your characters it's a sheet or portrait of, and how many of other people's */
  used_by?: string | null; used_others?: number;
};
export type LibPage = { assets: LibItem[]; totalPages: number };

export const nameOf = (a: LibItem) => a.title || a.link.split("/").pop() || `#${a.asset_id}`;
export const kindOfFile = (f: File): Kind | null =>
  f.type === "application/pdf" ? "pdf" : f.type.startsWith("image/") ? "image" : f.type.startsWith("video/") ? "video" : musicType(f) ? "audio"
  : f.type === "application/json" || /\.(json|txt|m?js)$/i.test(f.name) ? "json" : null;     // JSON, also kept as text; a sheet converter
/** A sheet converter: kept with the text files ("json"), told apart by its name. */
export const isScript = (name: string) => /\.m?js$/i.test(name.split(/[?#]/)[0]!);
/** "an image", in the page's language. */
export const kindName = (k: string) => { const name = t(`files.kind.${k}`); return name === `files.kind.${k}` ? k : name; };
/** "a PDF or an image". */
export const kindList = (ks: string[]) => new Intl.ListFormat(locale(), { type: "disjunction" }).format(ks.map(kindName));
export const ACCEPT: Record<Kind, string> = { pdf: "application/pdf", image: "image/*", video: "video/*", audio: "audio/*", json: "application/json,.json,text/plain,.txt,.js,.mjs" };

export const MIMES: Record<Kind, string> = {
  pdf: "application/pdf", image: "image/png,image/jpeg,image/gif,image/webp", video: "video/mp4,video/webm,video/quicktime",
  audio: "audio/mpeg,audio/ogg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/x-flac",
  json: "application/json,text/plain,text/javascript,application/javascript",
};

export type Shelf = "list" | "friends" | "public";
/** What a JSON file of the library was made as, by a workshop (the sheet workshop, the system workshop). */
export type JsonKind = "sheet" | "system" | "bestiary";
/** How a shelf is ordered: by name, where the file is (Drive, OneDrive, a link), when it was added, or who sees it. */
export type LibOrder = { by: "date" | "name" | "source" | "share"; desc: boolean };
export const LIB_ORDERS: LibOrder["by"][] = ["date", "name", "source", "share"];
/** Each order's usual way: newest first, the rest A→Z (public first). */
export const libOrder = (by: LibOrder["by"]): LibOrder => ({ by, desc: by === "date" });

/**
 * Your own files, what your friends share, or everything made public, one page; `name` narrows it to titles holding it.
 * `kind` "sheet" or "system": only JSON files that workshop saved (the public list only: its shelf).
 */
export const libraryPage = (which: Shelf, page: number, limit: number, name = "", order?: LibOrder, kind?: JsonKind) =>
  api.get<LibPage>(`/api/media/${which}?page=${page}&limit=${limit}${name.trim() ? `&name=${encodeURIComponent(name.trim())}` : ""}`
    + (order ? `&order=${order.by}&dir=${order.desc ? "desc" : "asc"}` : "") + (kind ? `&kind=${kind}` : ""));

/** Where the browser saves a library file from. */
export const libDownload = (assetId: number) => `/api/media/asset/${assetId}/download`;

// ---------------------------------------------------------------- the tutorial library
/** A file the site keeps for the tutorial (its sheet, its picture), offered at a tutorial table. */
export type TutorialItem = { id: number; title: string; type: string; file: string };
let tutorialOn = false;
/** Whether the files pickers offer the tutorial library: at a tutorial table (sync.ts). */
export const tutorialShelf = {
  on: () => tutorialOn,
  set(on: boolean) { if (on !== tutorialOn) { tutorialOn = on; window.dispatchEvent(new Event("tutorial:shelf")); } },
};
export const tutorialLibrary = async () => (await api.get<{ items: TutorialItem[] }>("/api/tutorial/library")).items;
/** Your own library's copy of one (made once): its id. */
export async function takeTutorial(id: number): Promise<number> {
  const r = await api.post<{ asset_id: number }>(`/api/tutorial/library/${id}/take`, {});
  window.dispatchEvent(new Event("media:added"));
  return r.asset_id;
}

/** Your whole library (50 at a time). */
export async function myLibrary(): Promise<LibItem[]> {
  const all: LibItem[] = [];
  for (let page = 1; page <= 20; page++) {
    const d = await libraryPage("list", page, 50).catch(() => null);
    if (!d) break;
    all.push(...d.assets);
    if (page >= (d.totalPages || 1)) break;
  }
  return all;
}

export type NewFile = { provider: string; link: string; file_type: string; title: string; file_extension: string | null; /** what a JSON file is */ json_kind?: JsonKind };

/** Adds a file to your library; whoever shows the library hears about it through "media:added". */
export async function addToLibrary(file: NewFile): Promise<number> {
  const added = await api.post<{ asset_id: number }>("/api/media/add", { ...file, share_rule: "private" });
  window.dispatchEvent(new CustomEvent("media:added", { detail: added }));
  return added.asset_id;
}

/** The kind of file a link leads to, by its ending; null when it isn't one we can use. */
export function kindOfLink(link: string): Kind | null {
  const ext = getFileExtension(link) ?? "";
  if (ext === "pdf") return "pdf";                          // character sheets
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return "image";
  if (MUSIC_ENDINGS.includes(ext)) return "audio";
  if (["json", "txt", "js", "mjs"].includes(ext)) return "json"; // a master's effects or rules, a JSON sheet, a sheet converter
  return ["mp4", "webm"].includes(ext) ? "video" : null;
}

/** What to call a file a link leads to: its name, without the address around it. */
export function titleOfLink(link: string): string {
  const last = link.split(/[?#]/)[0]!.replace(/\/+$/, "").split("/").pop() ?? "";
  let name = last;
  try { name = decodeURIComponent(last); } catch { /* not encoded: as it is */ }
  return name.trim() || link;
}

/** The words of a markdown file a link leads to; null when it isn't one. */
export async function textOfLink(link: string): Promise<string | null> {
  try { return (await api.get<{ text: string | null }>(`/api/media/link-text?link=${encodeURIComponent(link)}`)).text; }
  catch { return null; }
}

/** The kind of file a link leads to: by its ending, or else by what its server says it is (links with no ending). */
export async function kindOfLinkAsked(link: string): Promise<Kind | "unreached" | null> {
  const known = kindOfLink(link);
  if (known) return known;
  try {
    return (await api.get<{ kind: Kind | "unreached" | null }>(`/api/media/link-kind?link=${encodeURIComponent(link)}`)).kind;
  } catch { return null; }
}

/** The video a YouTube link leads to (watch, youtu.be, shorts, embed, live, music.youtube); null otherwise. */
export function youtubeIdOfLink(link: string): string | null {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined = null;
  if (host === "youtu.be") id = parts[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com")
    id = parts[0] === "watch" ? url.searchParams.get("v") : ["shorts", "embed", "live", "v"].includes(parts[0] ?? "") ? parts[1] : null;
  return isYoutubeId(id) ? id : null;
}
