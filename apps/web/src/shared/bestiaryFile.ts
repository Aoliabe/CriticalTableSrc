// bestiaryFile.ts — opening bestiaries (shared/bestiary.ts): one behind a link, or a file of your library. What was read stays in
// this page's memory, so it's fetched once.
import { cleanFileLink, readBestiary, type Bestiary, type BestiarySource } from "@criticaltable/shared";
import { t } from "../i18n/i18n";
import { api } from "./api";
import { libText } from "./libCache";
import { kindOfLinkAsked, myLibrary, nameOf, type LibItem } from "./library";

const kept = new Map<string, Promise<Bestiary>>();
/** `fresh`: not what was read before. */
export function keep(key: string, open: () => Promise<Bestiary>, fresh = false): Promise<Bestiary> {
  let p = fresh ? undefined : kept.get(key);
  if (!p) {
    p = open();
    kept.set(key, p);
    p.catch(() => { if (kept.get(key) === p) kept.delete(key); });     // a failure isn't remembered
  }
  return p;
}

/** One on the web, read by our server. */
export const linkedBestiary = (link: string, fresh = false) =>
  keep(link, () => api.get<Bestiary>(`/api/bestiary?link=${encodeURIComponent(link)}${fresh ? "&fresh=1" : ""}`), fresh);

/** A file of your library, or one on the shelf. */
export async function ownBestiary(asset: number, title = ""): Promise<Bestiary> {
  const b = readBestiary(await libText(asset), title);
  if (!b) throw new Error(t("bestiary.notOne"));
  return b;
}

/** Where a library file is: behind a link (then the link is enough), or only there. */
export function sourceOfItem(a: LibItem): BestiarySource {
  const link = a.provider === "link" ? cleanFileLink(a.link) : undefined;
  return link ? { link } : { asset: a.asset_id, title: nameOf(a) };
}
/** The same, of one of your library. */
export async function whereIs(asset: number): Promise<BestiarySource> {
  const a = (await myLibrary()).find(x => x.asset_id === asset);
  return a ? sourceOfItem(a) : { asset, title: `#${asset}` };
}

/** How a library file stands as a bestiary: on the shelf for anyone, still to be opened (at a table: also when its owner runs it), yours. */
export type BestiaryState = { asset: number; shelf: boolean; open: boolean; mine: boolean };
export const bestiaryStates = async (assets: number[], session?: string) =>
  (await api.get<{ states: BestiaryState[] }>(`/api/bestiary-states?assets=${assets.join(",")}${session ? `&session=${encodeURIComponent(session)}` : ""}`)).states;

/** Whether its sheets are for another system than `name` (either may not say). */
export function otherSystem(b: Bestiary, name: string): boolean {
  const plain = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  return !!b.system && !!name && plain(b.system) !== plain(name);
}

/** A picture behind a link, through our server: some sites don't show theirs elsewhere. */
export const linkPicture = (link: string) => `/api/media/preview?provider=link&link=${encodeURIComponent(link)}`;
export const isPictureLink = async (link: string) => { const k = await kindOfLinkAsked(link); return k === "image" || k === "video" ? k : null; };
