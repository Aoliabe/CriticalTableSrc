// scene.store.ts — the maps of each table and what's on them (picture, grid, tokens, turn order), kept in memory while people play
// and saved a moment after every change, so a server restart doesn't wipe it.
// Files aren't stored: each asset is a fingerprint (SHA-256) plus, when known, `lib` = the item of its owner's
// library (Google Drive / OneDrive / link) to fetch it from.
import crypto from "crypto";
import {
  DEFAULT_GRID, DEFAULT_HP_VIEW, cleanGrid, coverOf, entranceFrom, measured, noFight, noShades, packFog, packShades, seesHidden, unpackFog, unpackShades, type Shades, type AssetMeta, type Background, type Picture, type Area, type Exit, type Wall, type Drawing, type Fight, type FogMask, type Grid, type HpView, type Light, type MapLight, type Measures, type Role, type System, type Token,
} from "@criticaltable/shared";
import type { SavedMap, SavedTable } from "./scene.repository";

/** One scene (a "map" in older words): the maps laid out on it, and what's on them. */
export type Scene = {
  id: string;
  name: string;
  /** its maps, in the order they lie on each other (the last on top) */
  pictures: Picture[];
  /** never changed, only replaced */
  walls: Wall[];
  /** where players' tokens that come to it are put; null: around where they're sent */
  entrance: Area | null;
  /** areas that lead to other scenes */
  exits: Exit[];
  grid: Grid | null;
  tokens: Map<string, Token>;
  fight: Fight;
  fog: FogMask | null;
  /** twilight and darkness painted on it */
  shades: Shades;
  light: Light;
  /** never changed, only replaced */
  lights: MapLight[];
  /** never changed, only replaced */
  drawings: Drawing[];
};
export type Table = {
  /** in the order of the list; never empty */
  maps: Scene[];
  /** where the players are */
  active: string;
  /** what players see of monsters' HP */
  monsterHp: HpView;
  /** players see what the whole party sees, not only their own characters */
  sharedSight: boolean;
  /** spectators see everything that isn't hidden or under the fog, not only what the party sees */
  spectatorsSeeAll: boolean;
  /** the game's rules, as far as rolls go */
  system: System;
};

type Storage = {
  load(sessionId: string): Promise<SavedTable>;
  saveTable(sessionId: string, t: { active: string; monsterHp: HpView; sharedSight: boolean; spectatorsSeeAll: boolean; system: System; order: string[] }): Promise<void>;
  saveMap(sessionId: string, order: number, m: SavedMap): Promise<void>;
  removeMap(id: string): Promise<void>;
};

/** A scene's one map, from before scenes held several: where it always was, as big as its file. */
export const pictureOf = (b: Background): Picture => ({
  id: crypto.randomUUID(), name: b.asset.name.replace(/\.[^.]+$/, ""), type: b.type, asset: b.asset, x: 0, y: 0, w: 0, h: 0, turn: 0, flipX: false, flipY: false, hidden: false,
});

/** A map's grid, measured as the table does; none, while it would be the usual one. */
export const gridAs = (g: Grid | null, m: Measures): Grid | null => (g ? measured(g, m) : m.unit === DEFAULT_GRID.unit && m.diagonals === DEFAULT_GRID.diagonals ? null : measured(DEFAULT_GRID, m));

export const emptyMap = (name: string): Scene => ({ id: crypto.randomUUID(), name, pictures: [], walls: [], entrance: null, exits: [], grid: null, tokens: new Map(), fight: noFight(), fog: null, shades: noShades(), light: "normal", lights: [], drawings: [] });

export function createSceneStore(storage: Storage, saveDelayMs = 1500) {
  const tables = new Map<string, Table>();
  const loading = new Map<string, Promise<Table>>();
  const timers = new Map<string, NodeJS.Timeout>();
  const unsaved = new Map<string, Set<Scene>>();
  const watchers: ((sessionId: string) => void)[] = [];

  async function load(sessionId: string): Promise<Table> {
    try {
      const saved = await storage.load(sessionId);
      const maps = saved.maps.map(({ background, pictures, ...m }): Scene => ({ ...m, pictures: pictures ?? (background ? [pictureOf(background)] : []), tokens: new Map(m.tokens.map(t => [t.id, t])), fight: m.fight ?? noFight(), fog: unpackFog(m.fog), shades: unpackShades(m.shades) }));
      if (!maps.length) {
        maps.push(emptyMap("Map 1"));
        unsaved.set(sessionId, new Set(maps));                  // with the first change on any map
      }
      const active = maps.find(m => m.id === saved.active) ?? maps[0]!;
      // tables from before it was chosen for all maps: as where the players are
      const system = saved.measures || !active.grid ? saved.system : { ...saved.system, measures: { unit: active.grid.unit, diagonals: active.grid.diagonals } };
      for (const m of maps) {
        m.grid = gridAs(m.grid, system.measures);
        m.entrance = entranceFrom(m.entrance, cleanGrid(m.grid));
      }
      const t: Table = { maps, monsterHp: saved.monsterHp ?? DEFAULT_HP_VIEW, sharedSight: saved.sharedSight, spectatorsSeeAll: saved.spectatorsSeeAll, system, active: active.id };
      tables.set(sessionId, t);
      return t;
    } finally {
      loading.delete(sessionId);
    }
  }

  /** One write at a time per table, in order: an older one never lands after a newer one on a slow disk. */
  const writing = new Map<string, Promise<void>>();
  function save(sessionId: string): Promise<void> {
    timers.delete(sessionId);
    const run = (writing.get(sessionId) ?? Promise.resolve()).then(() => write(sessionId));
    writing.set(sessionId, run);
    void run.finally(() => { if (writing.get(sessionId) === run) writing.delete(sessionId); });
    return run;
  }
  async function write(sessionId: string) {
    const t = tables.get(sessionId), changed = unsaved.get(sessionId) ?? new Set<Scene>();
    unsaved.delete(sessionId);
    if (!t) return;
    try {
      for (const [i, m] of t.maps.entries()) if (changed.has(m)) await storage.saveMap(sessionId, i, { ...m, background: coverOf(m.pictures), tokens: [...m.tokens.values()], fog: packFog(m.fog), shades: packShades(m.shades) });
      await storage.saveTable(sessionId, { active: t.active, monsterHp: t.monsterHp, sharedSight: t.sharedSight, spectatorsSeeAll: t.spectatorsSeeAll, system: t.system, order: t.maps.map(m => m.id) });
    } catch (err) {
      console.error("Could not save the maps of", sessionId, err);
      unsaved.set(sessionId, new Set([...changed, ...unsaved.get(sessionId) ?? []]));
      if (!timers.has(sessionId)) timers.set(sessionId, setTimeout(() => { void save(sessionId); }, saveDelayMs * 4));     // again in a while
    }
  }

  const store = {
    /** A table, loaded the first time it's needed. */
    async table(sessionId: string): Promise<Table> {
      const have = tables.get(sessionId);
      if (have) return have;
      let p = loading.get(sessionId);
      if (!p) loading.set(sessionId, p = load(sessionId));
      return p;
    },

    /** A table that's already loaded. */
    peek: (sessionId: string): Table | undefined => tables.get(sessionId),

    /** That map, or the one the players are at. */
    async of(sessionId: string, mapId?: string): Promise<Scene> {
      const t = await store.table(sessionId);
      return t.maps.find(m => m.id === mapId) ?? t.maps.find(m => m.id === t.active)!;
    },

    /** The map someone looks at: whoever doesn't run the table is where the players are, always. */
    at: ({ sessionId, role, mapId }: { sessionId: string; role: Role; mapId?: string }) => store.of(sessionId, seesHidden(role) ? mapId : undefined),

    /** The tokens where the players are. */
    async tokensOf(sessionId: string): Promise<Token[]> { return [...(await store.of(sessionId)).tokens.values()]; },
    /** The tokens of all maps. */
    async allTokensOf(sessionId: string): Promise<Token[]> { return (await store.table(sessionId)).maps.flatMap(m => [...m.tokens.values()]); },

    /** The tables in memory, and the characters with a token on them (their saved maps may be a moment behind). */
    inMemory(): { tables: Set<string>; characters: Set<number> } {
      const characters = new Set<number>();
      for (const t of tables.values()) for (const m of t.maps) for (const x of m.tokens.values()) if (x.character) characters.add(x.character);
      return { tables: new Set(tables.keys()), characters };
    },

    /** Saves the table, and that map, shortly (changes during a drag are batched into one write). */
    saveSoon(sessionId: string, scene?: Scene) {
      if (scene) {
        const set = unsaved.get(sessionId);
        if (set) set.add(scene); else unsaved.set(sessionId, new Set([scene]));
      }
      clearTimeout(timers.get(sessionId));
      timers.set(sessionId, setTimeout(() => { void save(sessionId); }, saveDelayMs));
      for (const w of watchers) w(sessionId);
    },
    /** Calls `watch` whenever something changed. */
    onChange(watch: (sessionId: string) => void) { watchers.push(watch); },

    async removeMap(sessionId: string, scene: Scene) {
      const t = await store.table(sessionId);
      t.maps = t.maps.filter(m => m !== scene);
      unsaved.get(sessionId)?.delete(scene);
      await storage.removeMap(scene.id);
      store.saveSoon(sessionId);
    },

    /** Writes everything that's waiting right away (used when the server shuts down). */
    async flush() {
      for (const id of new Set([...timers.keys(), ...unsaved.keys()])) { clearTimeout(timers.get(id)); await save(id); }
      await Promise.all(writing.values());
    },

    /** Writes that table's waiting changes right away. */
    async flushOne(sessionId: string) {
      if (timers.has(sessionId) || unsaved.has(sessionId)) { clearTimeout(timers.get(sessionId)); await save(sessionId); }
      await writing.get(sessionId);
    },

    /** Drops a deleted table from memory, with any write still waiting for it. */
    forget(sessionId: string) {
      clearTimeout(timers.get(sessionId));
      timers.delete(sessionId); unsaved.delete(sessionId); tables.delete(sessionId);
    },

    /** The library item an asset can be fetched from, if anyone has saved it: on the map the players are at, or on any. */
    async sourceOf(sessionId: string, assetId: string, any: boolean): Promise<number | null> {
      const maps = any ? (await store.table(sessionId)).maps : [await store.of(sessionId)];
      return maps.flatMap(assetsIn).find(a => a.assetId === assetId && a.lib)?.lib ?? null;
    },

    /** Records where an asset can be fetched from, on every place it's used. */
    async attachSource(sessionId: string, assetId: string, lib: number) {
      for (const m of (await store.table(sessionId)).maps) {
        let changed = false;
        for (const a of assetsIn(m)) if (a.assetId === assetId && a.lib !== lib) { a.lib = lib; changed = true; }
        if (changed) store.saveSoon(sessionId, m);
      }
    },
  };
  return store;
}
export type SceneStore = ReturnType<typeof createSceneStore>;

/** Every asset on a map: its pictures, each token's and each door's. */
function assetsIn(s: Scene): AssetMeta[] {
  const list: AssetMeta[] = [...s.tokens.values()].map(t => t.asset).filter(Boolean);
  for (const p of s.pictures) list.push(p.asset);
  for (const w of s.walls) for (const look of [w.door?.closedLook, w.door?.openLook]) if (look) list.push(look.asset);
  return list;
}
