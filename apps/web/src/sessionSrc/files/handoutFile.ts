// handoutFile.ts — an address to show a handout's file with, kept while the page is open.
import type { AssetMeta } from "@criticaltable/shared";
import { ensureAsset } from "./transfer";

const urls = new Map<string, string>();

export const kindOfHandout = ({ mime }: AssetMeta) => (mime === "application/pdf" ? "pdf" : mime.startsWith("video/") ? "video" : "image");

/** From this browser, another player or its owner's cloud; throws when none has it. */
export async function handoutFile(asset: AssetMeta): Promise<string> {
  const have = urls.get(asset.assetId);
  if (have) return have;
  // with its type: a PDF only opens as one when the browser knows it is
  const url = URL.createObjectURL(new Blob([await ensureAsset(asset)], { type: asset.mime }));
  urls.set(asset.assetId, url);
  return url;
}
