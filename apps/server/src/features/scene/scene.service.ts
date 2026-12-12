// scene.service.ts — the map and the grid, and the files on the table.
import { ASSET_ID, LIMITS, canEditGrid, cleanGrid, cleanSystem, cleanTableEffects, isHpView, measured, seesHidden, type AssetMeta, type Grid, type HpView, type Identity, type System } from "@criticaltable/shared";
import { oneLine, textOf } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { StoredFile } from "../../core/files";
import type { Live } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { Access } from "../sessions/access";
import { gridAs, type Scene, type SceneStore } from "./scene.store";

/** The library, as far as a table needs it. */
export type SceneLibrary = { find(id: number): Promise<StoredFile | null> };
export type SceneNeeds = {
  scenes: SceneStore; library: SceneLibrary; access: Access; live: Live;
  /** files that aren't on a map: handouts, music */
  elsewhere: {
    sourceOf(sessionId: string, who: Identity, assetId: string): Promise<number | null>;
    attachSource(sessionId: string, assetId: string, lib: number): Promise<void>;
  };
  /** the grid changed: other tokens may be under the fog */
  regrid(sessionId: string, scene: Scene): Promise<void>;
  /** what players see of monsters changed */
  changed(sessionId: string): Promise<void>;
  /** the rules for fainting and dying changed */
  downs?(sessionId: string): Promise<void>;
  /** whose eyes they see with changed */
  looked(sessionId: string, scene: Scene): Promise<void>;
  /** a file on this table was saved in someone's library (`lib`) */
  sourced(sessionId: string, assetId: string, lib: number): Promise<void>;
};

export function createSceneService({ scenes, library, access, live, elsewhere, regrid, changed, downs, looked, sourced }: SceneNeeds) {
  /** True for an item of their own library (so nobody can point a table at someone else's files). */
  async function ownsItem(who: Identity, lib: unknown): Promise<boolean> {
    if (!who.userId || typeof lib !== "number" || !Number.isInteger(lib)) return false;
    return (await library.find(lib))?.owner === who.userId;
  }

  /** A file as someone puts it on the table: only what we know, within limits. */
  async function cleanAsset(who: Identity, a: any): Promise<AssetMeta> {
    if (!a || !ASSET_ID.test(a.assetId) || !(Number(a.size) > 0) || Number(a.size) > LIMITS.assetBytes) throw invalid("Invalid image");
    const asset: AssetMeta = {
      assetId: textOf(a.assetId), name: oneLine(a.name, LIMITS.assetName), mime: textOf(a.mime).slice(0, 80), size: Number(a.size),
    };
    if (await ownsItem(who, a.lib)) asset.lib = a.lib;        // only your own library items
    return asset;
  }

  return {
    cleanAsset,

    /** "Save for everyone": remembered for people who join later, and kept across restarts. */
    async setGrid(seat: Seat | null, raw: Grid): Promise<Grid> {
      if (!seat || !canEditGrid(seat.role)) throw forbidden("Only the owner, an admin or the master can change the grid");
      const s = await scenes.at(seat);
      s.grid = measured(cleanGrid(raw), (await scenes.table(seat.sessionId)).system.measures);
      scenes.saveSoon(seat.sessionId, s);
      await regrid(seat.sessionId, s);
      return s.grid;
    },

    /** What was chosen for this table; only for those who run it. */
    async settings(sessionId: string, who: Identity): Promise<{ monsterHp: HpView; sharedSight: boolean; spectatorsSeeAll: boolean }> {
      if (!seesHidden(await access.belongs(sessionId, who))) throw forbidden("Not allowed");
      const { monsterHp, sharedSight, spectatorsSeeAll } = await scenes.table(sessionId);
      return { monsterHp, sharedSight, spectatorsSeeAll };
    },

    /** The rules of that table's game; anyone at it may know them. */
    async system(sessionId: string): Promise<System> { return (await scenes.table(sessionId)).system; },

    async choose(seat: Seat | null, { monsterHp, sharedSight, spectatorsSeeAll, system, effects }: { monsterHp?: unknown; sharedSight?: unknown; spectatorsSeeAll?: unknown; system?: unknown; effects?: unknown }) {
      if (!seat || !seesHidden(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      const s = await scenes.table(seat.sessionId), hp = isHpView(monsterHp), sight = typeof sharedSight === "boolean", watch = typeof spectatorsSeeAll === "boolean";
      const book = !!effects && typeof effects === "object" ? effects as { put?: unknown; drop?: unknown; set?: unknown } : null;
      const rules = (!!system && typeof system === "object") || !!book;
      if (!hp && !sight && !watch && !rules) throw invalid("Choose one of the options");
      if (rules) {
        // the effects change only through `effects`: `set` is the whole list; else `put` replaces those of the same name, `drop` takes some away
        let kept = s.system.effects;
        if (book && Array.isArray(book.set)) kept = cleanTableEffects(book.set);
        else if (book) {
          const put = cleanTableEffects(book.put), drop = new Set((Array.isArray(book.drop) ? book.drop : []).filter(n => typeof n === "string").map(n => n.trim().toLowerCase()));
          for (const e of put) drop.add(e.name.toLowerCase());
          kept = [...put, ...kept.filter(e => !drop.has(e.name.toLowerCase()))];
        }
        system = { ...(system && typeof system === "object" ? system : s.system), effects: kept };
      }
      if (hp) s.monsterHp = monsterHp;
      if (sight) s.sharedSight = sharedSight;
      if (watch) s.spectatorsSeeAll = spectatorsSeeAll;
      const sawWas = JSON.stringify([s.system.vision, s.system.effects.map(e => e.light)]);         // standard sight, lights effects give
      const downWas = JSON.stringify([s.system.targets.soak, s.system.targets.down]);
      if (rules) {
        s.system = cleanSystem(system);
        for (const m of s.maps) {
          const grid = gridAs(m.grid, s.system.measures);
          if (grid !== m.grid) { m.grid = grid; scenes.saveSoon(seat.sessionId, m); }
        }
      }
      scenes.saveSoon(seat.sessionId);
      live.toRunners(seat.sessionId).emit("settings:state", { monsterHp: s.monsterHp, sharedSight: s.sharedSight, spectatorsSeeAll: s.spectatorsSeeAll });
      if (rules) live.toTable(seat.sessionId).emit("system:state", { system: s.system });
      if (hp) await changed(seat.sessionId);
      if (JSON.stringify([s.system.targets.soak, s.system.targets.down]) !== downWas) await downs?.(seat.sessionId);
      if (sight || watch || JSON.stringify([s.system.vision, s.system.effects.map(e => e.light)]) !== sawWas) await looked(seat.sessionId, await scenes.of(seat.sessionId));
    },

    /**
     * A copy of a table image was saved in someone's cloud library: remember where to fetch it from, so people who
     * join later can load it even when nobody at the table has it.
     */
    async rememberSource(seat: Seat | null, assetId: unknown, lib: unknown) {
      if (!seat || !ASSET_ID.test(textOf(assetId)) || !(await ownsItem(seat.who, lib))) return;
      await scenes.attachSource(seat.sessionId, assetId as string, lib as number);
      await elsewhere.attachSource(seat.sessionId, assetId as string, lib as number);
      await sourced(seat.sessionId, assetId as string, lib as number);
    },

    /**
     * Where a file on this table is saved. Only for people at the table, and only files the table uses: the browser
     * asks for this when no other player online has the file.
     */
    async fileOf(sessionId: string, who: Identity, assetId: string): Promise<StoredFile> {
      if (!ASSET_ID.test(assetId)) throw invalid("Bad asset id");
      const role = await access.roleOf(sessionId, who);
      if (!role) throw forbidden("Not at this table");
      const lib = await scenes.sourceOf(sessionId, assetId, seesHidden(role)) ?? await elsewhere.sourceOf(sessionId, who, assetId);
      if (!lib) throw notFound("Nobody saved this file anywhere yet");
      const file = await library.find(lib);
      if (!file) throw notFound("The saved copy was removed from its owner's library");
      return file;
    },
  };
}
export type SceneService = ReturnType<typeof createSceneService>;
