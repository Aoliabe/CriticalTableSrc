// dropped.ts — what was dropped or chosen: files of this computer, or a picture dragged from a web page.
import { withType } from "./filetype";

/** The web address of what was dragged from a page: its picture's, or else the link's; null for files of this computer. */
export function droppedLink(dt: Pick<DataTransfer, "getData">): string | null {
  const html = dt.getData("text/html"), src = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(html)?.[1];
  const uri = dt.getData("text/uri-list").split("\n").map(l => l.trim()).find(l => l &&!l.startsWith("#"));
  for (const raw of [src, uri]) {
    if (!raw) continue;
    try {
      const url = new URL(raw.replace(/&amp;/g, "&"));
      if (url.protocol === "https:" && url.origin !== globalThis.location?.origin) return url.href;
    } catch { /* not an address */ }
  }
  return null;
}

/** Only a link was dropped (some browsers give no file): the picture is fetched through our server (when logged in). */
export async function fileOfLink(link: string): Promise<File | null> {
  const res = await fetch(`/api/media/preview?provider=link&link=${encodeURIComponent(link)}`).catch(() => null);
  if (!res?.ok) return null;
  const blob = await res.blob();
  return withType(new File([blob], decodeURIComponent(new URL(link).pathname.split("/").pop() || "") || "image", { type: blob.type }));
}

/** The files dropped, each with its type; a picture that came as a link only, when `links`. Call it in the drop itself: what it carries is gone after. */
export async function droppedFiles(dt: DataTransfer, links = true): Promise<File[]> {
  const files = [...dt.files], link = files.length || !links ? null : droppedLink(dt), linked = link && await fileOfLink(link);
  return linked ? [linked] : Promise.all(files.map(withType));
}
