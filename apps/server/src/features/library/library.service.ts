// library.service.ts — the files people import, share with friends and use as their picture.
import { LIMITS, cleanCrop, rawLink, type Crop } from "@criticaltable/shared";
import { idOf, oneLine, pageOf, textOf, type Page } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { StoredFile } from "../../core/files";
import { ORDERS, type JsonKind, type LibraryRepository, type Order } from "./library.repository";

const TYPES = ["image", "video", "pdf", "audio", "json", "other"];
const SHARE = ["all", "private", "friends"];
const JSON_KINDS: JsonKind[] = ["sheet", "system", "bestiary"];
const kindOf = (raw: unknown): JsonKind | null => JSON_KINDS.find(k => k === raw) ?? null;
const MAX_LINK = 512;                // as long as the database keeps

export type LibraryNeeds = {
  repo: LibraryRepository;
  files: {
    supports(provider: unknown): provider is string; check(file: StoredFile): Promise<boolean>;
    linkKind(link: string): Promise<string | null>;
    linkText(link: string, max: number): Promise<string | null>;
  };
};

const cropOf = (b: Record<string, unknown>): Crop => cleanCrop({ scale: b.token_scale, x: b.token_x, y: b.token_y });
type Asked = { page?: unknown; limit?: unknown; name?: unknown; order?: unknown; dir?: unknown; kind?: unknown };
/** The searched name, if any: one line, at most 100 characters. */
const nameOf = (asked: Asked) => textOf(asked.name).replace(/\s+/g, " ").trim().slice(0, 100);
/** The asked order; anything else: newest first. Dates go newest first unless asked "asc", the rest A→Z unless "desc". */
const orderOf = (asked: Asked): Order => {
  const by = ORDERS.find(o => o === asked.order) ?? "date";
  return { by, desc: by === "date" ? asked.dir !== "asc" : asked.dir === "desc" };
};
const listOf = ({ total, rows }: { total: number; rows: any[] }, p: Page) =>
  ({ assets: rows, currentPage: p.page, totalPages: Math.ceil(total / p.limit), totalItems: total });

export function createLibraryService({ repo, files }: LibraryNeeds) {
  const linkOf = (provider: unknown, raw: unknown): { provider: string; link: string } => {
    const link = textOf(raw);
    // "site": the site's own files, put in libraries only by the tutorial (tutorial.service.ts); "copy": a character's own sheet
    if (!files.supports(provider) || provider === "site" || provider === "copy" || !link) throw invalid("Missing or invalid parameters");
    if (link.length > MAX_LINK) throw invalid("That link is too long");
    return { provider, link };
  };
  const visible = async (userId: number, assetId: unknown) => {
    const id = idOf(assetId);
    const item = id ? await repo.visible(id, userId) : null;
    if (!item) throw notFound("Asset not found");
    return item;
  };

  return {
    async list(userId: number, asked: Asked) { const p = pageOf(asked); return listOf(await repo.ofUser(userId, p, nameOf(asked), orderOf(asked)), p); },
    async friends(userId: number, asked: Asked) { const p = pageOf(asked); return listOf(await repo.ofFriends(userId, p, nameOf(asked), orderOf(asked)), p); },
    /** The public catalogue: all that's shared with everyone, your own too; with `kind` ("sheet"), only JSON files made as that. */
    async everyone(userId: number, asked: Asked) {
      const p = pageOf(asked);
      return listOf(await repo.ofEveryone(userId, p, nameOf(asked), orderOf(asked), kindOf(asked.kind)), p);
    },

    /** Adds a file (once), and makes it the profile picture if asked. Returns its id. */
    async add(userId: number, data: Record<string, unknown>): Promise<number> {
      const file = { owner: userId, ...linkOf(data.provider, data.link) };
      const type = textOf(data.file_type), shareRule = textOf(data.share_rule);
      if (!TYPES.includes(type) || !SHARE.includes(shareRule)) throw invalid("Missing or invalid parameters");
      if (!(await files.check(file))) throw invalid("Could not validate this file. Is the account linked?");

      const asPicture = !!data.is_user_token, crop = cropOf(data), jsonKind = type === "json" ? kindOf(data.json_kind) : null;
      const had = await repo.findFile(userId, file.provider, file.link);
      if (had?.takenDown) throw forbidden("This file was taken down for breaking the Terms of Service");
      if (!had)
        return repo.add({
          ...file, type, shareRule, asPicture, crop, jsonKind,
          title: oneLine(data.title, 255), extension: oneLine(data.file_extension, 10),
        });
      if (had.hidden) await repo.unhide(had.id, userId, shareRule);
      if (asPicture) await repo.usePicture(had.id, userId, crop);
      if (jsonKind && !had.jsonKind) await repo.markKind(had.id, userId, jsonKind);
      return had.id;
    },

    /** Off the library; what a character or a table uses stays where it's used (adding the same file brings it back). */
    async remove(userId: number, assetId: unknown) {
      const id = idOf(assetId);
      if (!id || !(await repo.remove(id, userId))) throw notFound("Asset not found");
    },

    /** Says what one of your JSON files is made as ("sheet", "system": a workshop saved it, and its shelf lists it once public). */
    async markKind(userId: number, assetId: unknown, raw: unknown) {
      const id = idOf(assetId), kind = kindOf(raw);
      if (!id || !kind) throw invalid("Invalid parameters");
      if (!(await repo.markKind(id, userId, kind))) throw notFound("Asset not found");
    },

    /** Gives a file the name people see (a link's label). */
    async rename(userId: number, assetId: unknown, raw: unknown) {
      const id = idOf(assetId), title = oneLine(raw, 255);
      if (!id || !title) throw invalid("Invalid parameters");
      if (!(await repo.rename(id, userId, title))) throw notFound("Asset not found");
    },

    async share(userId: number, assetId: unknown, rule: unknown) {
      const id = idOf(assetId);
      if (!id || !SHARE.includes(textOf(rule))) throw invalid("Invalid parameters");
      if (!(await repo.share(id, userId, rule as string))) throw notFound("Asset not found");
    },

    /** Copies a friend's file into your library. A link is copied here; a file in the owner's Drive/OneDrive is copied by
     *  the cloner's browser into their own cloud first (`needsCopy`), then told here with `copy`: their new item's id. */
    async clone(userId: number, assetId: unknown, copy?: unknown): Promise<"done" | "already" | "needsCopy"> {
      const a = await visible(userId, assetId);
      if (a.owner === userId) throw notFound("Asset not found");
      if (a.provider === "link") {
        const had = await repo.findFile(userId, a.provider, a.link);
        if (had?.hidden && !had.takenDown) { await repo.unhide(had.id, userId, "private"); return "done"; }
        if (had) return "already";
        await repo.add({ ...a, owner: userId, shareRule: "private", asPicture: false, crop: cleanCrop({}) });
        return "done";
      }
      const had = await repo.clonedOf(userId, a.id);
      if (had?.hidden && !had.takenDown) { await repo.unhide(had.id, userId, "private"); return "done"; }
      if (had) return "already";
      if (copy === undefined || copy === null) return "needsCopy";
      const copyId = idOf(copy), mine = copyId === null ? null : await repo.find(copyId);
      if (!mine || mine.owner !== userId) throw notFound("Asset not found");
      await repo.markCloned(mine.id, userId, a.id);
      if (a.jsonKind && !mine.jsonKind) await repo.markKind(mine.id, userId, a.jsonKind);   // a cloned sheet stays one
      return "done";
    },

    /** What kind of file a link with no ending leads to (image, pdf…), asked of its server; null if none we use. */
    async linkKind(raw: unknown): Promise<string | null> {
      const { link } = linkOf("link", raw);
      return files.linkKind(link).catch(() => null);
    },

    /** The words of a markdown file a link leads to (a handout's text); null if it isn't one. */
    async linkText(raw: unknown): Promise<string | null> {
      const { link } = linkOf("link", rawLink(textOf(raw)));
      return files.linkText(link, LIMITS.handoutText * 4).catch(() => null);
    },

    // ---------------------------------------------------------------- showing files
    /** One you just picked (not saved yet), with your own account. */
    picked: (userId: number, provider: unknown, link: unknown): StoredFile => ({ owner: userId, ...linkOf(provider, link) }),
    /** A saved one: yours, or a friend's shared one, with its owner's account. */
    saved: (userId: number, assetId: unknown): Promise<StoredFile> => visible(userId, assetId),
    /** A saved one to keep on your computer, with the name to save it as. */
    async download(userId: number, assetId: unknown): Promise<{ file: StoredFile; name: string }> {
      const a = await visible(userId, assetId);
      const last = a.link.split("?")[0]!.split("/").pop() || "";
      let fromLink = last;
      try { fromLink = decodeURIComponent(last); } catch { /* not encoded: as it is */ }
      const name = a.title || fromLink || `asset-${a.id}`;
      return { file: a, name };
    },

    // ---------------------------------------------------------------- the profile picture
    async picture(userId: number) {
      const p = await repo.picture(userId);
      if (!p) throw notFound("No token");
      return p;
    },
    async pictureFile(userId: number): Promise<StoredFile> {
      const p = await repo.picture(userId);
      if (!p) throw notFound("No token image");
      return { owner: userId, provider: p.provider, link: p.link };
    },
    async framePicture(userId: number, data: Record<string, unknown>) {
      if (!(await repo.framePicture(userId, cropOf(data)))) throw notFound("No token to adjust");
    },
    /** Back to the default one; the file stays in the library. */
    clearPicture: (userId: number) => repo.clearPicture(userId),
  };
}
export type LibraryService = ReturnType<typeof createLibraryService>;
