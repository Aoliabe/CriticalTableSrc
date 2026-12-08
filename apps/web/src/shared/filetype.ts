import { LIMITS, MUSIC_ENDINGS, musicType } from "@criticaltable/shared";

const USABLE = ["png", "jpg", "jpeg", "gif", "webp", "pdf", "mp4", "webm", "json", "txt", "js", "mjs", ...MUSIC_ENDINGS];

/** What a file name or a link ends in (a link's ?query and #part left out), if it's a file we can use; null otherwise. */
export function getFileExtension(filename: string): string | null {
  const path = /^[a-z]+:\/\//i.test(filename) ? filename.split(/[?#]/)[0]! : filename;
  const last = path.split("/").pop() ?? "";
  if (!last.includes(".")) return null;
  const ext = last.split(".").pop()!.toLowerCase();
  return USABLE.includes(ext) ? ext : null;
}

const TEXT_TYPES = ["application/json", "text/plain", "text/javascript", "application/javascript", "application/x-javascript"];

/** `name` tells a JSON file apart when its cloud calls it plain text. */
export function detectFileTypeFromMime(mimeType: string, name = ""): "image" | "video" | "pdf" | "audio" | "json" | "other" {
    if (TEXT_TYPES.includes(mimeType) || /\.(json|txt|m?js)$/i.test(name)) return "json";    // JSON, also kept as text; a sheet converter
    if (mimeType.startsWith("image/")) return "image";
    if (mimeType.startsWith("video/")) return "video";
    if (mimeType === "application/pdf") return "pdf";
    if (musicType({ type: mimeType })) return "audio";
    return "other";
  }

/** Something that can be a map or a token. */
export const isPicture = (file: { type: string }) => /^(image|video)\//.test(file.type);

/** A video or GIF token too big to play on every table at once. */
export const tooBigToMove = (file: { type: string; size: number }) =>
  (file.type.startsWith("video/") || file.type === "image/gif") && file.size > LIMITS.movingTokenBytes;
