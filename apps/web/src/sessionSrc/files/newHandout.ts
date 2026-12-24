// newHandout.ts — a file that becomes a handout.
import { LIMITS, isHandoutFile, youtubeAsset, type AssetMeta } from "@criticaltable/shared";
import { probeYoutube } from "../engine/youtube";
import { addHandout } from "../store/actions";
import { keepAvailable } from "./availability";
import { registerLocalAsset } from "./transfer";
import { t } from "../../i18n/i18n";

/** A file of this computer (or of the library), known to the table; `put` does something with it. */
export async function withFile<T>(file: File, lib: number | undefined, put: (asset: AssetMeta) => Promise<T>): Promise<T> {
  if (!isHandoutFile(file.type)) throw new Error(t("handouts.pickFile"));
  const asset = await registerLocalAsset(file);
  if (lib) asset.lib = lib;
  const done = await put(asset);
  void keepAvailable(file, asset);
  return done;
}
export const titleOf = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, LIMITS.handoutTitle);

export const newHandout = (file: File, lib?: number) => withFile(file, lib, asset => addHandout({ title: titleOf(file.name), asset }));

/** A YouTube video: each page plays it with YouTube's player. */
export async function newYoutubeHandout(id: string) {
  const title = (await probeYoutube(id)).title.slice(0, LIMITS.handoutTitle);
  await addHandout({ title, asset: youtubeAsset(id, title) });
}
