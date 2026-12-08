// mediaUrls.ts — an address to show a table file with, one per file, kept while the page is open.
import type { AssetMeta } from "@criticaltable/shared";
import { ensureAsset } from "./transfer";

const urls = new Map<string, string>();

/** The file comes from this browser, another player or its owner's cloud; throws when none has it. */
export async function mediaUrl(asset: AssetMeta): Promise<string> {
  const have = urls.get(asset.assetId);
  if (have) return have;
  const url = URL.createObjectURL(await ensureAsset(asset));
  urls.set(asset.assetId, url);
  return url;
}

/** A file this person just put on the table. */
export function rememberUrl(assetId: string, file: File) {
  if (!urls.has(assetId)) urls.set(assetId, URL.createObjectURL(file));
}

export const kindOf = (mime: string) => (mime.startsWith("video/") ? "video" : "image");
