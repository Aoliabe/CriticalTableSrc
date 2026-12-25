// tutorial.service.ts — the tutorial: an admin picks a table as its template; whoever starts it plays their own copy of it, as a
// player, at a table owned by the built-in "Mestre Tutorial" account. Copies unused for a week are deleted.
import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { aimsOf, DEFAULT_HP_VIEW, LIMITS, cleanCrop, type Drawing, type Token } from "@criticaltable/shared";
import { idOf, nameLine, textOf } from "../../core/clean";
import { invalid, notFound } from "../../core/errors";
import { siteType } from "../cloud/files";
import type { LibraryRepository } from "../library/library.repository";
import type { Access } from "../sessions/access";
import type { SavedMap, SceneRepository } from "../scene/scene.repository";
import type { TutorialPlayer, TutorialRepository } from "./tutorial.repository";

const KEEP_DAYS = 7;
const EVERY_MS = 6 * 60 * 60 * 1000;
const GUEST_PICKS = 6;                // sheets a guest may pick at their copy

export type TutorialNeeds = {
  repo: TutorialRepository;
  maps: Pick<SceneRepository, "load" | "saveMap" | "saveTable">;
  /** writes the template's waiting changes first; drops a deleted copy from memory */
  store: { flushOne(sessionId: string): Promise<void>; forget(sessionId: string): void };
  access: Access;
  log(adminId: number, action: string, target: string, note?: string): Promise<void>;
  /** the tutorial library: files of `dir` (apps/web/assets/Tutorial) in the tutorial account's library, as "site" files */
  library: Pick<LibraryRepository, "add" | "find" | "findFile" | "remove">;
  dir: string;
};

/** An item of the tutorial library. */
export type TutorialItem = { id: number; title: string; type: string; file: string };

/** A guest's copy: their key, the template's token that becomes theirs, and their own copy of its character. */
export type GuestCopy = { key: string; token: string; character: number };
/** The guest's ready-made token (a guest can't make a character): the first PC of the template owner's with a sheet, on the map it opens on. */
export const readyMade = (saved: { maps: SavedMap[]; active?: string | null }, ownerKey: string): Token | null => {
  const map = saved.maps.find(m => m.id === saved.active) ?? saved.maps[0];
  return map?.tokens.find(t => t.owner === ownerKey && t.kind === "pc" && !!t.character) ?? null;
};

/** A map of the template as the copy's: new map id, the copy's resource ids, the master's marks for the template owner's.
 *  Only the template owner's tokens come along (monsters, doors): players' tokens from trying it out stay behind. A guest
 *  gets their ready-made token (`readyMade`). */
export function mapFor(m: SavedMap, ids: Map<number, number>, ownerKey: string, masterKey: string, guest?: GuestCopy): SavedMap {
  const res = <T>(r: Record<string, T> | undefined) => r && Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (ids.has(Number(k)) ? [[String(ids.get(Number(k))), v]] : [])));
  const json = JSON.stringify(m).split(JSON.stringify(ownerKey)).join(JSON.stringify(masterKey));
  const copy: SavedMap = { ...JSON.parse(json), id: crypto.randomUUID() };
  copy.tokens = copy.tokens.filter((t: Token) => t.owner === masterKey).map((t: Token) => ({
    ...t, res: res(t.res) ?? {}, ...(t.sizeGave ? { sizeGave: res(t.sizeGave) } : {}), ...(t.sizeTook ? { sizeTook: res(t.sizeTook) } : {}),
    ...(guest && t.id === guest.token ? { owner: guest.key, character: guest.character } : {}),
    ...(t.effects ? { effects: t.effects.map(e => ({ ...e, ...(e.gave ? { gave: res(e.gave) } : {}), ...(e.took ? { took: res(e.took) } : {}), ...(e.upkeep ? { upkeep: res(e.upkeep) } : {}) })) } : {}),
  }));
  if (copy.fight) copy.fight = { order: copy.fight.order.filter(f => copy.tokens.some(t => t.id === f.id)), turn: copy.fight.turn, round: copy.fight.round };
  if (copy.fight?.turn && !copy.fight.order.some(f => f.id === copy.fight!.turn)) copy.fight = { ...copy.fight, turn: null, round: 0 };
  copy.drawings = copy.drawings.map((d: Drawing) => (d.aim ? { ...d, aim: aimsOf(d).map(a => ({ ...a, res: a.res.flatMap(r => (ids.has(r) ? [ids.get(r)!] : [])) })) } : d));
  return copy;
}

export function createTutorialService({ repo, maps, store, access, log, library, dir }: TutorialNeeds) {
  const masterId = async () => {
    const id = Number(await repo.setting("tutorial_master"));
    if (!id) throw notFound("The tutorial's account is missing");
    return id;
  };

  async function remove(id: string) {
    store.forget(id);
    const characters = (await maps.load(id).catch(() => ({ maps: [] as SavedMap[] }))).maps.flatMap(m => m.tokens.flatMap(t => (t.character ? [t.character] : [])));
    await repo.removeCopy(id);
    await repo.removeCharacters(characters, await masterId());       // a guest's ready-made ones
  }

  /** A new copy of the template for them. */
  async function copy(templateId: string, player: TutorialPlayer): Promise<string> {
    const template = await repo.table(templateId);
    if (!template) throw notFound("The tutorial's table is gone");
    const owner = await masterId(), to = crypto.randomUUID();
    await store.flushOne(templateId);
    const saved = await maps.load(templateId);
    const ownerKey = `u:${template.user_id}`, ready = "guest" in player ? readyMade(saved, ownerKey) : null;
    let guest: GuestCopy | undefined;
    try {
      const ids = await repo.copyRows(templateId, to, owner, player);
      const character = ready && "guest" in player ? await repo.copyCharacter(ready.character!, owner) : null;
      if (character && "guest" in player) guest = { key: `g:${player.guest.id}`, token: ready!.id, character };
      const newIds = new Map<string, string>();
      const copies = saved.maps.map(m => mapFor(m, ids, ownerKey, `u:${owner}`, guest));
      saved.maps.forEach((m, i) => newIds.set(m.id, copies[i]!.id));
      for (const [i, c] of copies.entries())                     // their exits lead to the copy's own scenes
        await maps.saveMap(to, i, { ...c, exits: (c.exits ?? []).map(e => ({ ...e, to: newIds.get(e.to ?? "") ?? null })) });
      const first = saved.maps[0];
      if (first) await maps.saveTable(to, {
        active: newIds.get(saved.active ?? "") ?? newIds.get(first.id)!, monsterHp: saved.monsterHp ?? DEFAULT_HP_VIEW, sharedSight: saved.sharedSight,
        spectatorsSeeAll: saved.spectatorsSeeAll, system: saved.system, order: saved.maps.map(m => newIds.get(m.id)!),
      });
    } catch (err) {
      await repo.removeCopy(to).catch(() => {});
      if (guest) await repo.removeCharacters([guest.character], owner).catch(() => {});
      throw err;
    }
    return to;
  }

  /** A file of the tutorial library, by its id. */
  const itemOf = async (raw: unknown) => {
    const id = idOf(raw), item = id ? await library.find(id) : null;
    if (!item || item.owner !== (await masterId()) || item.provider !== "site" || item.takenDown) throw notFound("Not in the tutorial library");
    return item;
  };
  /** guest key → tutorial item → the character made for them (in memory: a restart only makes a second pick make another) */
  const guestPicks = new Map<string, Map<number, number>>();

  /** The files in the folder the site can give out. */
  const folder = async () => (await fs.readdir(dir).catch(() => [] as string[])).filter(f => !f.startsWith(".") && siteType(f)).sort();

  const service = {
    /** What's in the tutorial library, for anyone signed in to pick. */
    async library(): Promise<TutorialItem[]> {
      return repo.siteFiles(await masterId());
    },

    /** The library and the folder's files that could go in it, for the admin page. */
    async shelf() {
      const id = Number(await repo.setting("tutorial_master"));
      return { library: id ? await repo.siteFiles(id) : [], files: await folder() };
    },

    async addToLibrary(adminId: number, raw: unknown) {
      const file = textOf(raw);
      if (!(await folder()).includes(file)) throw notFound("No such file in the Tutorial folder");
      const owner = await masterId();
      if (await library.findFile(owner, "site", file)) return;
      await library.add({
        owner, provider: "site", link: file, type: siteType(file)!.kind, title: file.replace(/\.[^.]+$/, ""), extension: file.split(".").pop()!.toLowerCase(),
        shareRule: "private", asPicture: false, crop: cleanCrop({}),
      });
      await log(adminId, "tutorial library", file);
    },

    async removeFromLibrary(adminId: number, raw: unknown) {
      const id = idOf(raw);
      if (!id || !(await library.remove(id, await masterId()))) throw notFound("Not in the tutorial library");
      await log(adminId, "tutorial library", String(id), "removed");
    },

    /** Their own library's copy of a tutorial library item (made once), to use as any file of theirs. */
    async take(userId: number, raw: unknown): Promise<number> {
      const id = idOf(raw), owner = await masterId();
      const item = id ? await library.find(id) : null;
      if (!item || item.owner !== owner || item.provider !== "site") throw notFound("Not in the tutorial library");
      if (userId === owner) return item.id;
      const had = await library.findFile(userId, "site", item.link);
      if (had) return had.id;
      return library.add({ ...item, owner: userId, shareRule: "private", asPicture: false, crop: cleanCrop({}) });
    },

    /** A tutorial library file, for anyone (guests too): where it lies on disk and its type. */
    async file(raw: unknown): Promise<{ at: string; mime: string }> {
      const item = await itemOf(raw);
      return { at: path.join(dir, item.link), mime: siteType(item.link)!.mime };
    },

    /** A guest's pick of a tutorial sheet, at their copy: a character of the tutorial account's with it (gone with the copy once
     *  its token is placed), which only that guest may put on a token (`granted`). The same pick gives the same character. */
    async guestSheet(guest: { id: string } | undefined, sessionId: unknown, raw: unknown): Promise<{ character: number; name: string }> {
      if (!guest || typeof sessionId !== "string" || (await repo.copyOfGuest(guest.id)) !== sessionId) throw notFound("Not your tutorial table");
      const item = await itemOf(raw);
      if (item.type !== "json") throw invalid("Not a sheet");
      const key = `g:${guest.id}`, mine = guestPicks.get(key) ?? new Map<number, number>(), name = (item.title || "Hero").slice(0, LIMITS.characterName);
      const had = mine.get(item.id);
      if (had) return { character: had, name };
      if (mine.size >= GUEST_PICKS) throw invalid("Too many sheets picked");
      const character = await repo.makeCharacter(await masterId(), name, item.id);
      guestPicks.set(key, mine.set(item.id, character));
      return { character, name };
    },

    /** Whether this guest picked that character (guestSheet). */
    granted(guestKey: string, characterId: unknown): boolean {
      return [...(guestPicks.get(guestKey)?.values() ?? [])].includes(characterId as number);
    },

    /** The template, for the admin page. */
    async template(): Promise<{ sessionId: string | null; name: string | null; copies: number }> {
      const id = await repo.setting("tutorial_table");
      const t = id ? await repo.table(id) : null;
      return { sessionId: t?.session_id ?? null, name: t?.name ?? null, copies: await repo.countCopies() };
    },

    /** Only a table the admin runs, and not a copy. Empty: no tutorial. */
    async setTemplate(adminId: number, raw: unknown) {
      const id = textOf(raw);
      if (!id) { await repo.setSetting("tutorial_table", null); await log(adminId, "tutorial", "none"); return; }
      const t = await repo.table(id);
      if (!t) throw notFound("No table with that id");
      if (t.tutorial_for !== null) throw invalid("That table is someone's copy of the tutorial");
      await access.manages(id, adminId);
      await repo.setSetting("tutorial_table", id);
      await log(adminId, "tutorial", id, t.name);
    },

    /** Their copy (a new one when `fresh`, or when they have none). Throws when there's no tutorial. */
    async start(userId: number, fresh: boolean): Promise<string> {
      const templateId = await repo.setting("tutorial_table");
      if (!templateId) throw notFound("There's no tutorial yet");
      const [mine, ...older] = await repo.copiesOf(userId);
      for (const id of older) await remove(id);
      if (mine && !fresh) return mine;
      if (mine) await remove(mine);
      return copy(templateId, { userId });
    },

    /** Whether there's a tutorial to play. */
    async available(): Promise<boolean> {
      return !!(await repo.setting("tutorial_table"));
    },

    /** A visitor without an account: the copy they play (theirs, if their guest cookie has one), and who they are now. */
    async tryAsGuest(had: { id: string; name: string } | undefined, rawName: unknown): Promise<{ sessionId: string; guest: { id: string; name: string } }> {
      const templateId = await repo.setting("tutorial_table");
      if (!templateId) throw notFound("There's no tutorial yet");
      const mine = had && await repo.copyOfGuest(had.id);
      if (mine && had) return { sessionId: mine, guest: had };
      const name = nameLine(rawName, LIMITS.guestName);
      const guest = { id: crypto.randomUUID(), name: name.length >= 2 ? name : "Guest" };
      return { sessionId: await copy(templateId, { guest }), guest };
    },

    /** Deletes copies unused for a week, now and every 6 hours. */
    startCleanup() {
      const run = async () => {
        try {
          const stale = await repo.staleCopies(KEEP_DAYS);
          for (const id of stale) await remove(id);
          if (stale.length) console.log(`Tutorial: removed ${stale.length} unused copy(ies).`);
        } catch (err) { console.error("Tutorial cleanup failed:", err); }
      };
      void run();
      setInterval(run, EVERY_MS).unref();
    },
  };
  return service;
}
export type TutorialService = ReturnType<typeof createTutorialService>;
