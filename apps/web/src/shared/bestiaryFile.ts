// bestiaryFile.ts — opening bestiaries (shared/bestiary.ts): one behind a link, or a file of your library. What was read stays in
// this page's memory, so it's fetched once.
import { cleanFileLink, readBestiary, type Bestiary } from "@criticaltable/shared";
import { t } from "../i18n/i18n";
import { api } from "./api";
import { libText } from "./libCache";
import { kindOfLinkAsked, myLibrary, nameOf } from "./library";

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

/** A file of your library. */
export async function ownBestiary(asset: number, title = ""): Promise<Bestiary> {
  const b = readBestiary(await libText(asset), title);
  if (!b) throw new Error(t("bestiary.notOne"));
  return b;
}

/** Where a file of your library is: behind a link (then the link is enough), or only there. */
export async function whereIs(asset: number): Promise<{ link: string } | { asset: number; title: string }> {
  const a = (await myLibrary()).find(x => x.asset_id === asset), link = a?.provider === "link" ? cleanFileLink(a.link) : undefined;
  return link ? { link } : { asset, title: a ? nameOf(a) : `#${asset}` };
}

/** Whether its sheets are for another system than `name` (either may not say). */
export function otherSystem(b: Bestiary, name: string): boolean {
  const plain = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  return !!b.system && !!name && plain(b.system) !== plain(name);
}

/** A picture behind a link, through our server: some sites don't show theirs elsewhere. */
export const linkPicture = (link: string) => `/api/media/preview?provider=link&link=${encodeURIComponent(link)}`;
export const isPictureLink = async (link: string) => { const k = await kindOfLinkAsked(link); return k === "image" || k === "video" ? k : null; };
