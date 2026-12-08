// Music: files of whoever runs the table, that everyone there hears at the same moment.
import type { AssetMeta } from "./media";
import { runsTable } from "./roles";

export type Track = { id: number; title: string; /** how long it is */ seconds: number; asset: AssetMeta };

/** After a track: the next one, around and around; the same one; or the next one, until the last. */
export const REPEATS = ["list", "one", "off"] as const;
export type Repeat = (typeof REPEATS)[number];
export const isRepeat = (v: unknown): v is Repeat => (REPEATS as readonly unknown[]).includes(v);

/** What's playing. Players don't get titles: they may give something away. */
export type Music = {
  track: Track | null;
  playing: boolean;
  /** in seconds, when this was sent */
  position: number;
  repeat: Repeat;
  /** the table's, 0 to 1; each person has their own on top of it */
  volume: number;
  /** what comes after it: the pages fetch it in time */
  next: AssetMeta | null;
};

export const canManageMusic = runsTable;

/** A YouTube video, played by YouTube's own player in each page: no file goes around. Its assetId is "youtube:<video id>". */
export const YOUTUBE_MIME = "video/x-youtube";
const YOUTUBE_ID = /^[\w-]{11}$/;
export const isYoutubeId = (v: unknown): v is string => typeof v === "string" && YOUTUBE_ID.test(v);
/** The video's id, when it's one. */
export function youtubeOf(asset: AssetMeta | null | undefined): string | null {
  if (asset?.mime !== YOUTUBE_MIME) return null;
  const id = asset.assetId.slice("youtube:".length);
  return isYoutubeId(id) ? id : null;
}
export const youtubeAsset = (id: string, title: string): AssetMeta => ({ assetId: `youtube:${id}`, name: title, mime: YOUTUBE_MIME, size: 0 });


/** Where it is, so long after it was told. */
export function musicAt({ track, playing, position, repeat }: Pick<Music, "track" | "playing" | "position" | "repeat">, msAfter: number): number {
  if (!track) return 0;
  const at = position + (playing ? Math.max(0, msAfter) / 1000 : 0);
  return repeat === "one" ? at % track.seconds : Math.min(at, track.seconds);
}

/** Each with the endings it has. */
const TYPES: Record<string, string[]> = {
  "audio/mpeg": ["mp3"], "audio/ogg": ["ogg", "oga", "opus"], "audio/wav": ["wav"], "audio/mp4": ["m4a"],
  "audio/aac": ["aac"], "audio/flac": ["flac"], "audio/webm": ["weba"],
};
/** The same ones, as some computers and storages call them. */
const ALSO: Record<string, string> = {
  "audio/mp3": "audio/mpeg", "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/vnd.wave": "audio/wav", "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4", "audio/x-flac": "audio/flac", "audio/opus": "audio/ogg", "application/ogg": "audio/ogg", "audio/x-aac": "audio/aac",
};
export const MUSIC_ENDINGS = Object.values(TYPES).flat();
export const isMusicType = (mime: string) => Object.keys(TYPES).includes(mime);

/** The type of a music file, by what it's called or how its name ends; null when it's something else. */
export function musicType({ type, name = "" }: { type: string; name?: string }): string | null {
  const said = ALSO[type] ?? type;
  if (isMusicType(said)) return said;
  if (type && type !== "application/octet-stream") return null;
  const ending = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() ?? "";
  return Object.keys(TYPES).find(t => TYPES[t]!.includes(ending)) ?? null;
}
