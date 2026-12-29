// files.ts — getting at saved files, wherever they are: a cloud account (through its owner's permission) or a link.
import { promises as fs } from "fs";
import path from "path";
import { Readable, Transform } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import type { Response as ExpressResponse } from "express";
import { BESTIARY, LIMITS, musicType } from "@criticaltable/shared";
import { conflict, invalid, notFound, tooLarge, unsupported, upstream } from "../../core/errors";
import type { SendFile, StoredFile } from "../../core/files";
import { safeFetch } from "../../core/safeFetch";
import type { CloudProvider } from "./providers";

/** A place files can be saved in. */
export interface FileSource {
  readonly name: string;
  /** True if it's a file we can use. */
  check(owner: number, link: string): Promise<boolean>;
  /** Asks for its contents. */
  open(owner: number, link: string): Promise<Response>;
}

const OURS = "https://raw.githubusercontent.com/Aoliabe/CriticalTableSrc/main/docs/examples/", OURS_DIR = path.resolve(__dirname, "../../../../../docs/examples");
/** One of the examples we publish on GitHub, from this server's own copy; null when it isn't one of those (then it's asked of the web).
 *  Systems and tables link to them: one that was published is never renamed or taken out of docs/examples. */
async function ourExample(link: string): Promise<Response | null> {
  const name = link.startsWith(OURS) ? link.slice(OURS.length) : "";
  if (!/^[a-z0-9-]+\.json$/.test(name)) return null;
  const bytes = await fs.readFile(path.join(OURS_DIR, name)).catch(() => null);
  return bytes && new Response(new Uint8Array(bytes), { headers: { "content-type": "application/json", "content-length": String(bytes.length) } });
}

/** The link of an example, for those the workshops' shelves offer; null for a name none of them has. */
export const exampleLink = (name: unknown) => (typeof name === "string" && /^[a-z0-9-]+\.json$/.test(name) ? OURS + name : null);

/** A link to a file on the web. */
export const linkSource: FileSource = {
  name: "link",
  async check(_owner, link) {
    try { if (new URL(link).protocol === "https:") return true; } catch { /* not an address */ }
    throw invalid("Only https links are allowed");
  },
  open: async (_owner, link) => (await ourExample(link)) ?? safeFetch(link),
};

/** A file kept only in its owner's browser (no cloud linked): named by its SHA-256; the table shares it from there, player to
 *  player, and the server can't give it out. */
export const browserSource: FileSource = {
  name: "browser",
  async check(_owner, link) { return /^[0-9a-f]{64}$/.test(link); },
  async open() { throw conflict("This file is kept in its owner's browser"); },
};

/** A sheet copied into a character: its text is in our database. */
export const copySource = (find: (owner: number, link: string) => Promise<string | null>): FileSource => ({
  name: "copy",
  check: async (owner, link) => (await find(owner, link)) !== null,
  async open(owner, link) {
    const text = await find(owner, link);
    if (text === null) throw notFound("That file no longer exists");
    const bytes = new TextEncoder().encode(text);
    return new Response(bytes, { headers: { "content-type": "application/json", "content-length": String(bytes.length) } });
  },
});

/** What a file kept with the site is, by its ending; null if not one we serve. */
export const siteType = (name: string): { mime: string; kind: string } | null => {
  const end = name.split(".").pop()!.toLowerCase();
  const mime = ({ json: "application/json", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
    webp: "image/webp", mp4: "video/mp4", webm: "video/webm" } as Record<string, string>)[end];
  return mime ? { mime, kind: end === "json" ? "json" : end === "pdf" ? "pdf" : mime.split("/")[0]! } : null;
};

/** A file kept with the site itself, in one folder (the tutorial's sheet and picture): named by its file name only. */
export const siteSource = (dir: string): FileSource => {
  const inside = (link: string) => (link && path.basename(link) === link && !link.startsWith(".") && siteType(link) ? path.join(dir, link) : null);
  return {
    name: "site",
    async check(_owner, link) {
      const at = inside(link);
      return !!at && fs.stat(at).then(s => s.isFile(), () => false);
    },
    async open(_owner, link) {
      const at = inside(link);
      const bytes = at ? await fs.readFile(at).catch(() => null) : null;
      if (!bytes) return new Response("Not found", { status: 404 });
      return new Response(new Uint8Array(bytes), { headers: { "content-type": siteType(link)!.mime, "content-length": String(bytes.length) } });
    },
  };
};

/** A file in someone's cloud account. */
export const cloudSource = (p: CloudProvider, cloud: { accessToken(userId: number, provider: string): Promise<string | null> }): FileSource => ({
  name: p.name,
  async check(owner, link) {
    try {
      const token = await cloud.accessToken(owner, p.name);
      return !!token && await p.check(link, token);
    } catch (err) {
      console.error(`${p.name} validation:`, (err as Error).message);
      return false;
    }
  },
  async open(owner, link) {
    const token = await cloud.accessToken(owner, p.name);
    if (!token) throw conflict("Provider not linked");
    return p.open(link, token);
  },
});

const MAX_BYTES = 25 * 1024 * 1024;
const MEDIA = /^(image\/(png|jpe?g|gif|webp)|video\/(mp4|webm))$/;
const PDF = "application/pdf";
const JSON_TYPE = "application/json";
const JSON_BYTES = BESTIARY.bytes;      // a bestiary; a system file with its library of actions is half that
/** Hosts and clouds send JSON under several names, and a system or effects file may be kept as .txt: the page reads it as JSON.
 *  A sheet converter (.js/.mjs) is text the page reads too; it goes out as JSON, so a browser never runs it from here. */
const SCRIPT_TYPES = ["text/javascript", "application/javascript", "application/x-javascript"];
const isJson = (type: string, link: string) =>
  type === JSON_TYPE || type === "text/json" || type === "text/plain" || SCRIPT_TYPES.includes(type)
  || (["application/octet-stream", ""].includes(type) && /\.(json|txt|m?js)(\?|$)/i.test(link));

export function createFiles(sources: FileSource[]) {
  const known = new Map(sources.map(s => [s.name, s]));

  const send: SendFile = async (res, file, { allowPdf = false, allowJson = false, download } = {}) => {
    const source = known.get(file.provider);
    if (!source) throw invalid("Unsupported provider");
    const from = await source.open(file.owner, file.link);
    if (!from.ok) {
      console.error(`files: ${file.provider} answered ${from.status}`, (await from.text()).slice(0, 300));
      throw upstream("Could not fetch the file");
    }
    if (!from.body) throw upstream("Empty response");

    let type = (from.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    // some hosts send PDFs as a generic download
    if (type === "application/octet-stream" && /\.pdf(\?|$)/i.test(file.link)) type = PDF;
    const json = allowJson && isJson(type, file.link);
    if (json) type = JSON_TYPE;
    const music = !json && musicType({ type, name: file.link.split("?")[0] });
    if (music) type = music;
    const max = music ? LIMITS.musicBytes : json ? JSON_BYTES : MAX_BYTES;
    if (!music && !json && !MEDIA.test(type) && !(allowPdf && type === PDF)) throw unsupported("Not a supported file type");
    if (Number(from.headers.get("content-length") ?? 0) > max) throw tooLarge("File too large");

    setHeaders(res, type);
    if (download) res.setHeader("Content-Disposition", attachment(download, type));
    let sent = 0;
    const cap = new Transform({
      transform(chunk, _enc, done) {
        sent += chunk.length;
        if (sent > max) done(new Error("File too large")); else done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(from.body as NodeReadableStream), cap, res);
  };

  /** All of it, if it isn't bigger than that; null otherwise. */
  async function read(file: StoredFile, max: number): Promise<{ type: string; bytes: Buffer } | null> {
    const from = await known.get(file.provider)?.open(file.owner, file.link);
    if (!from?.ok || !from.body || Number(from.headers.get("content-length") ?? 0) > max) return null;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of Readable.fromWeb(from.body as NodeReadableStream)) {
      if ((size += chunk.length) > max) return null;
      chunks.push(Buffer.from(chunk));
    }
    return { type: (from.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase(), bytes: Buffer.concat(chunks) };
  }

  /** What kind of file a link leads to, by what its server says it is (for links that don't end in it); null if none we use,
   *  "unreached" if its server wouldn't give it (gone, or private: a private GitHub file answers 404). */
  async function linkKind(link: string): Promise<string | null> {
    await linkSource.check(0, link);
    const from = await linkSource.open(0, link).catch(() => null);
    if (!from) return "unreached";
    void from.body?.cancel().catch(() => {});
    if (!from.ok) return "unreached";
    const type = (from.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (type === PDF) return "pdf";
    if (/^image\/(png|jpe?g|gif|webp)$/.test(type)) return "image";
    if (/^video\/(mp4|webm)$/.test(type)) return "video";
    if (musicType({ type, name: link.split("?")[0] })) return "audio";
    return isJson(type, link) ? "json" : null;
  }

  /** The words of a markdown or plain-text file a link leads to, at most `max` bytes of them; null if it isn't one. */
  async function linkText(link: string, max: number): Promise<string | null> {
    await linkSource.check(0, link);
    const from = await linkSource.open(0, link).catch(() => null);
    if (!from?.ok || !from.body) return null;
    const type = (from.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!/^text\/(plain|markdown|x-markdown)$/.test(type) && !(type === "application/octet-stream" && /\.(md|markdown)(\?|$)/i.test(link))) {
      void from.body.cancel().catch(() => {});
      return null;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of Readable.fromWeb(from.body as NodeReadableStream)) {
      chunks.push(Buffer.from(chunk));
      if ((size += chunk.length) >= max) break;                 // the beginning is enough: the rest wouldn't fit
    }
    return Buffer.concat(chunks).subarray(0, max).toString("utf8").replace(/�$/, "");
  }

  return {
    send,
    read,
    linkKind,
    linkText,
    /** Whether files can be saved there at all. */
    supports: (provider: unknown): provider is string => typeof provider === "string" && known.has(provider),
    /** True if the file is there and we can use it. */
    async check({ owner, provider, link }: StoredFile): Promise<boolean> {
      return (await known.get(provider)?.check(owner, link)) ?? false;
    },
  };
}
export type Files = ReturnType<typeof createFiles>;

const ENDINGS: Record<string, string> = {
  "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/webp": "webp",
  "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/flac": "flac", "audio/x-flac": "flac",
};

/** Saved as `name` (with its ending added when it has none): plain ASCII for old browsers, the real name (RFC 5987) for the rest. */
function attachment(name: string, type: string): string {
  let clean = name.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, "").trim().slice(0, 150) || "asset";
  const ending = ENDINGS[type];
  if (ending && !/\.[a-z0-9]{2,4}$/i.test(clean)) clean += `.${ending}`;
  const ascii = clean.replace(/[^ -~]/g, "_").replace(/[%;]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

/** The browser shows it as what it is, and runs nothing in it. */
function setHeaders(res: ExpressResponse, type: string) {
  res.setHeader("Content-Type", type);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (type === PDF) {
    // the browser's PDF viewer needs to run: no sandbox here, but shown inline and never as our page
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Content-Security-Policy", "default-src 'none'; object-src 'self'; frame-ancestors 'self'");
  } else {
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  }
  res.setHeader("Cache-Control", "private, max-age=300");
}
