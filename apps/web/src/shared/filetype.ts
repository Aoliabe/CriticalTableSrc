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

/** What a picture or video is by its first bytes: its type and ending. */
function kindOfBytes(b: Uint8Array): { type: string; ext: string } | null {
  const at = (from: number, text: string) => [...text].every((c, i) => b[from + i] === c.charCodeAt(0));
  if (at(0, "RIFF") && at(8, "WEBP")) return { type: "image/webp", ext: "webp" };
  if (at(1, "PNG") && b[0] === 0x89) return { type: "image/png", ext: "png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (at(0, "GIF8")) return { type: "image/gif", ext: "gif" };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { type: "video/webm", ext: "webm" };
  if (at(4, "ftyp") && ["isom", "iso2", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V "].some(x => at(8, x))) return { type: "video/mp4", ext: "mp4" };
  return null;
}

/** The file with its type, when the browser gave none (some computers don't know .webp): a picture or video is told by its contents. */
export async function withType(file: File): Promise<File> {
  if (file.type && file.type !== "application/octet-stream") return file;
  if (musicType(file)) return file;
  const is = kindOfBytes(new Uint8Array(await file.slice(0, 16).arrayBuffer().catch(() => new ArrayBuffer(0))));
  if (!is) return file;
  return new File([file], getFileExtension(file.name) ? file.name : `${file.name}.${is.ext}`, { type: is.type, lastModified: file.lastModified });
}

/** A video or GIF token too big to play on every table at once. */
export const tooBigToMove = (file: { type: string; size: number }) =>
  (file.type.startsWith("video/") || file.type === "image/gif") && file.size > LIMITS.movingTokenBytes;
