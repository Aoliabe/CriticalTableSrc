// newMusic.ts — a file that becomes the table's music.
import { LIMITS, MUSIC_ENDINGS, musicType, youtubeAsset } from "@criticaltable/shared";
import { probeYoutube } from "../engine/youtube";
import { addTrack } from "../store/actions";
import { keepAvailable } from "./availability";
import { titleOf } from "./newHandout";
import { registerLocalAsset } from "./transfer";
import { t } from "../../i18n/i18n";

export const isMusic = (f: File) => musicType(f) !== null;
export const MUSIC_ACCEPT = ["audio/*", ...MUSIC_ENDINGS.map(e => `.${e}`)].join(",");

/** How long it is, in seconds; throws when this browser can't play it. */
function lengthOf(file: Blob): Promise<number> {
  return new Promise((ok, no) => {
    const audio = new Audio(), url = URL.createObjectURL(file);
    const done = (seconds: number) => {
      URL.revokeObjectURL(url);
      if (Number.isFinite(seconds) && seconds > 0) ok(seconds); else no(new Error(t("music.browserCanTPlay")));
    };
    audio.preload = "metadata";
    audio.onerror = () => done(NaN);
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration)) return done(audio.duration);
      audio.ondurationchange = () => { if (Number.isFinite(audio.duration)) done(audio.duration); };      // some only say it once the end was seen
      audio.currentTime = 1e7;
    };
    audio.src = url;
  });
}

/** `lib`: it's from the user's own library. */
export async function newMusic(given: File, lib?: number) {
  const type = musicType(given);
  if (!type) throw new Error(t("music.pickFile"));
  if (given.size > LIMITS.musicBytes) throw new Error(`${given.name} is too large (max 60 MB).`);
  const file = given.type === type ? given : new File([given], given.name, { type });
  const seconds = await lengthOf(file), asset = await registerLocalAsset(file);
  if (lib) asset.lib = lib;
  await addTrack({ title: titleOf(file.name).slice(0, LIMITS.trackTitle), seconds, asset });
  void keepAvailable(file, asset);
}

/** A YouTube video: each page plays it with YouTube's player. */
export async function newYoutubeMusic(id: string) {
  const { seconds, title } = await probeYoutube(id);
  if (seconds > LIMITS.trackSeconds) throw new Error(t("music.videoTooLong"));
  const name = title.slice(0, LIMITS.trackTitle);
  await addTrack({ title: name, seconds, asset: youtubeAsset(id, name) });
}
