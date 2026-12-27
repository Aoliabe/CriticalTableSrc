// maps.service.ts — the maps of a table: the list, looking at one, showing one to the players, and tokens going from one to another.
// Only those who run the table know there are others.
import crypto from "crypto";
import {
  LIMITS, DOOR_LOOKS, DOOR_REACH, canEditToken, canManageMaps, cleanDoor, cleanLights, cleanWallBlocks, doorMiddle, canManageVision, cleanGrid, cleanPicturePatch, cleanSpot, cleanArea, cleanExits, entranceFrom, clampNumber, coverOf, followPicture, pictureUnder, seenWalls, identityOf, isLight, isMonster, measured, packFog, packShades, patched, personKey, seenPictures, seesDrawing, seesHidden,
  SCENE_FORMAT, SHADES, cleanCrop, cleanDrawing, isSceneFile, isTokenKind, sizeBack, unpackFog,
  type AssetMeta, type Door, type DoorLook, type Identity, type MapList, type MapState, type Picture, type Point, type Resource, type Role, type SceneFile, type Token, type Wall,
} from "@criticaltable/shared";
import { cleanPatch as cleanTokenPatch, sized } from "../tokens/tokens.rules";
import { nameLine, textOf } from "../../core/clean";
import { arriveAt } from "./arrive";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { FogService } from "./fog.service";
import type { FightService } from "../fight/fight.service";
import type { Access } from "../sessions/access";
import { emptyMap, type Scene, type SceneStore } from "./scene.store";
import type { SightService } from "./sight.service";

export type MapNeeds = {
  scenes: SceneStore;
  access: Access;
  live: Live;
  sight: Pick<SightService, "enter" | "party" | "check">;
  fight: Pick<FightService, "forget" | "finish" | "release">;
  fog: Pick<FogService, "cover">;
  resources(sessionId: string): Promise<Resource[]>;
  cleanAsset(who: Identity, raw: unknown): Promise<AssetMeta>;
  /** the characters of tokens that went with their map */
  tidy(characters: Token["character"][]): Promise<void>;
};

const LIST_MS = 250;
const FAR = 100_000;

export function createMapService({ scenes, access, live, sight, fight, fog, resources, cleanAsset, tidy }: MapNeeds) {
  // ---------------------------------------------------------------- the list
  async function list(sessionId: string): Promise<MapList> {
    const t = await scenes.table(sessionId);
    return {
      active: t.active,
      maps: t.maps.map(m => ({
        id: m.id, name: m.name, background: coverOf(m.pictures), fighting: m.fight.round > 0, pictures: m.pictures.map(({ id, name, hidden }) => ({ id, name, hidden })),
        tokens: [...m.tokens.values()].map(({ id, name, asset, crop, owner, character, kind, hidden }) => ({ id, name, asset, crop, owner, character, kind, hidden })),
      })),
    };
  }
  const timers = new Map<string, NodeJS.Timeout>(), told = new Map<string, string>();
  async function tell(sessionId: string) {
    timers.delete(sessionId);
    const now = await list(sessionId), text = JSON.stringify(now);
    if (told.get(sessionId) === text) return;                   // tokens only moved about
    told.set(sessionId, text);
    live.toRunners(sessionId).emit("map:list", now);
  }
  function touch(sessionId: string) {
    clearTimeout(timers.get(sessionId));
    timers.set(sessionId, setTimeout(() => { void tell(sessionId).catch(err => console.error("The list of maps:", err)); }, LIST_MS));
  }

  // ---------------------------------------------------------------- who, and which map
  function runner(seat: Seat | null): Seat {
    if (!seat || !canManageMaps(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
    return seat;
  }
  async function mapOf(sessionId: string, id: unknown): Promise<Scene> {
    const m = (await scenes.table(sessionId)).maps.find(x => x.id === id);
    if (!m) throw notFound("That map is gone");
    return m;
  }
  async function isPlayers(sessionId: string, t: Token) {
    return !isMonster(t, await access.roleOf(sessionId, identityOf(t.owner)));
  }

  /** A map as those who run the table get it, or as that player does. */
  async function stateOf(sessionId: string, m: Scene, player: string | null): Promise<MapState> {
    const what = player === null ? { eyes: await sight.party(sessionId, m), tokens: [...m.tokens.values()], fight: m.fight } : await sight.enter(sessionId, m, player);
    const pictures = seenPictures(m.pictures, player === null);
    return { id: m.id, background: coverOf(pictures), pictures, walls: seenWalls(m.walls, player === null), entrance: player === null ? m.entrance : null, exits: player === null ? m.exits : [], grid: m.grid, fog: packFog(m.fog), shades: packShades(m.shades), light: m.light, lights: m.lights, drawings: player === null ? m.drawings : m.drawings.filter(d => seesDrawing(null, d) && (!d.token || what.tokens.some(t => t.id === d.token))), ...what };
  }

  /** The maps of a scene, to everyone looking at it, as each may see them. */
  function tellPictures(sessionId: string, m: Scene) {
    live.onMap(sessionId, m.id).toRunners.emit("scene:pictures", { pictures: m.pictures });
    const seen = { pictures: seenPictures(m.pictures, false) };
    for (const p of live.players(sessionId, m.id)) p.emit("scene:pictures", seen);
    touch(sessionId);                                           // their names and eyes are in the list
  }
  /** A new map in a scene, from someone's file. */
  async function pictureFrom(who: Identity, raw: any): Promise<Picture> {
    const asset = await cleanAsset(who, raw?.asset), at = cleanPicturePatch(raw);
    return {
      id: crypto.randomUUID(), name: at.name || nameLine(asset.name.replace(/\.[^.]+$/, ""), LIMITS.mapName) || "Map", type: raw?.type === "video" ? "video" : "image", asset,
      x: at.x ?? 0, y: at.y ?? 0, w: at.w ?? 0, h: at.h ?? 0, turn: at.turn ?? 0, flipX: at.flipX ?? false, flipY: at.flipY ?? false, hidden: at.hidden ?? false,
      ...(at.layer ? { layer: at.layer } : {}), ...(at.seeThrough === false ? { seeThrough: false } : {}), ...(at.backdrop ? { backdrop: true } : {}),
    };
  }
  /** A door's picture, from someone's file. */
  async function lookOf(who: Identity, raw: any): Promise<DoorLook | undefined> {
    if (!raw || typeof raw !== "object") return undefined;
    return { type: raw.type === "video" ? "video" : "image", asset: { ...(await cleanAsset(who, raw.asset)), by: personKey(who) } };
  }
  /** Walls someone sent, on that scene's maps; an id the page chose (so it can undo it) is kept when it's new there. */
  async function wallsFrom(who: Identity, m: Scene, raw: unknown): Promise<Wall[]> {
    const list: any[] = Array.isArray(raw) ? raw : [], taken = new Set(m.walls.map(w => w.id));
    return (await Promise.all(list.map(async w => {
      const a = cleanSpot(w?.a), b = cleanSpot(w?.b), blocks = cleanWallBlocks(w?.blocks), door = cleanDoor(w?.door);
      if (door) for (const k of DOOR_LOOKS) { const look = await lookOf(who, w.door[k]).catch(() => undefined); if (look) door[k] = look; }   // a door put back
      const asked = typeof w?.id === "string" && /^[\w-]{8,64}$/.test(w.id) && !taken.has(w.id) ? w.id as string : crypto.randomUUID();
      taken.add(asked);
      return a && b && (a.x !== b.x || a.y !== b.y) ? [{ id: asked, a, b, picture: pictureUnder(m.pictures, { a, b }), ...(blocks && !door && { blocks }), ...(door && { door }) }] : [];
    }))).flat();
  }
  /** The scene they look at (or that one), and one of its maps. */
  async function pictureOf(seat: Seat, id: unknown, map?: unknown) {
    const m = map ? await mapOf(seat.sessionId, map) : await scenes.at(seat), p = m.pictures.find(x => x.id === id);
    if (!p) throw notFound("That map is gone");
    return { m, p };
  }
  /** Something about walls changed: the walls themselves, and who sees what. */
  async function tellWalls(sessionId: string, m: Scene) {
    scenes.saveSoon(sessionId, m);
    live.onMap(sessionId, m.id).toRunners.emit("scene:walls", { walls: m.walls });
    const seen = { walls: seenWalls(m.walls, false) };
    for (const p of live.players(sessionId, m.id)) p.emit("scene:walls", seen);
    await sight.check(sessionId, m).finish();
  }

  // ---------------------------------------------------------------- tokens from one map to another
  /** Takes them off, and puts them together around `at` (with players' tokens: in the scene's entrance, if it has one). */
  async function carry(sessionId: string, from: Scene, to: Scene, tokens: Token[], raw: unknown) {
    const players = await Promise.all(tokens.map(t => isPlayers(sessionId, t)));
    const p = (raw ?? {}) as Partial<Point>, num = (v: unknown) => clampNumber(v, -FAR, FAR, 500);
    const where = to.entrance && players.some(Boolean) ? to.entrance : { x: num(p.x), y: num(p.y), w: 0, h: 0 };
    const spots = arriveAt(cleanGrid(to.grid), where, tokens.length, Math.max(1, ...tokens.map(t => t.size)));
    for (const [i, t] of tokens.entries()) {
      await fight.forget(sessionId, from, t.id);
      from.tokens.delete(t.id);
      Object.assign(t, spots[i]);
      to.tokens.set(t.id, t);
      const along = from.drawings.filter(d => d.token === t.id);
      if (along.length) {
        from.drawings = from.drawings.filter(d => d.token !== t.id);
        to.drawings = [...to.drawings, ...along];
        live.onMap(sessionId, from.id).toAll.emit("draw:removed", { ids: along.map(d => d.id) });
        for (const d of along) live.onMap(sessionId, to.id).toRunners.emit("draw:added", d);       // players ask, once they see the token
      }
      await fog.cover(sessionId, to, t);
    }
    scenes.saveSoon(sessionId, from);
    scenes.saveSoon(sessionId, to);
  }

  return {
    /** Something on a table changed: those who run it get the list, if that's in it. */
    touched: touch,

    /** The map of someone who sits down. */
    async place(sessionId: string, role: Role, wanted: unknown): Promise<string> {
      live.playersAt(sessionId, (await scenes.table(sessionId)).active);
      return (await scenes.at({ sessionId, role, mapId: textOf(wanted) })).id;
    },
    /** What's there, once they look at it (so nothing that happens meanwhile is missed). */
    async state(sessionId: string, role: Role, who: Identity, mapId: string): Promise<MapState> {
      return stateOf(sessionId, await scenes.at({ sessionId, role, mapId }), seesHidden(role) ? null : personKey(who));
    },
    /** For those who run the table. */
    async list(sessionId: string, role: Role): Promise<MapList | null> {
      return seesHidden(role) ? list(sessionId) : null;
    },

    /** A map to look at alone. */
    async find(from: Seat | null, id: unknown): Promise<string> {
      return (await mapOf(runner(from).sessionId, id)).id;
    },

    /** A new map (with or without a picture and a grid); returns its id. */
    async add(from: Seat | null, raw: any): Promise<string> {
      const { sessionId, who } = runner(from), t = await scenes.table(sessionId);
      if (t.maps.length >= LIMITS.maps) throw invalid("That's a lot of maps: delete some first");
      const m = emptyMap(nameLine(raw?.name, LIMITS.mapName) || `Map ${t.maps.length + 1}`);
      if (raw?.asset) m.pictures = [await pictureFrom(who, { ...raw, name: undefined, x: 0, y: 0 })];
      if (raw?.grid && typeof raw.grid === "object") m.grid = measured(cleanGrid(raw.grid), t.system.measures);
      else {                                                    // shown and measured like the map they come from
        const here = (await scenes.at(from!)).grid;
        if (here) m.grid = cleanGrid({ ...here, width: undefined, height: undefined, xOffset: 0, yOffset: 0 });
      }
      t.maps.push(m);
      scenes.saveSoon(sessionId, m);
      return m.id;
    },

    async rename(from: Seat | null, id: unknown, name: unknown) {
      const { sessionId } = runner(from), m = await mapOf(sessionId, id), clean = nameLine(name, LIMITS.mapName);
      if (!clean) throw invalid("Give the map a name");
      m.name = clean;
      scenes.saveSoon(sessionId, m);
    },

    /** Right before `before` in the list (null: last). */
    async move(from: Seat | null, id: unknown, before: unknown) {
      const { sessionId } = runner(from), m = await mapOf(sessionId, id), t = await scenes.table(sessionId);
      if (id === before) return;
      const rest = t.maps.filter(x => x !== m), at = rest.findIndex(x => x.id === before);
      t.maps = at < 0 ? [...rest, m] : [...rest.slice(0, at), m, ...rest.slice(at)];
      scenes.saveSoon(sessionId);
    },

    /** Another one like it: its picture, grid and monsters; players' tokens are only in one place. */
    async copy(from: Seat | null, id: unknown) {
      const { sessionId } = runner(from), m = await mapOf(sessionId, id), t = await scenes.table(sessionId);
      if (t.maps.length >= LIMITS.maps) throw invalid("That's a lot of maps: delete some first");
      const c = emptyMap(`${m.name.slice(0, LIMITS.mapName - 5)} copy`);
      const ids = new Map(m.pictures.map(p => [p.id, crypto.randomUUID()]));
      c.pictures = m.pictures.map(p => ({ ...structuredClone(p), id: ids.get(p.id)! }));
      c.walls = m.walls.map(w => (w.picture ? { ...w, picture: ids.get(w.picture) ?? "" } : w));      // on the copy's own maps
      c.entrance = m.entrance;
      c.exits = m.exits.map(e => ({ ...e, id: crypto.randomUUID() }));
      c.grid = structuredClone(m.grid);
      c.light = m.light;
      c.lights = m.lights;
      c.fog = m.fog;                                            // a mask is never changed, only replaced
      c.shades = { ...m.shades };
      for (const x of m.tokens.values()) if (!(await isPlayers(sessionId, x))) {
        const y = { ...structuredClone(x), id: crypto.randomUUID() };
        c.tokens.set(y.id, y);
      }
      t.maps.splice(t.maps.indexOf(m) + 1, 0, c);
      scenes.saveSoon(sessionId, c);
    },

    /** As a file to keep: all but the players' tokens and what's going on. */
    async exportScene(from: Seat | null, id: unknown): Promise<SceneFile> {
      const { sessionId } = runner(from), m = await mapOf(sessionId, id), all = await resources(sessionId), tokens: SceneFile["tokens"] = [];
      for (const x of m.tokens.values()) if (!(await isPlayers(sessionId, x))) {
        const { id: _id, owner: _o, character: _c, fogged: _f, effects: _e, sizeGave, sizeTook, sizeOwn, ...rest } = structuredClone(x);
        if (sizeOwn) Object.assign(rest, sizeOwn);                 // its effects stay here, and the size they gave it
        tokens.push(sizeGave ? { ...rest, res: sizeBack(rest.res, { sizeGave, sizeTook }, all) } : rest);      // its size lends them again where it's read
      }
      return {
        format: SCENE_FORMAT, version: 1, name: m.name, grid: m.grid, light: m.light, lights: m.lights, entrance: m.entrance, exits: m.exits.map(e => ({ ...e, to: null })),
        pictures: m.pictures, walls: m.walls, tokens,
        drawings: m.drawings.filter(d => !d.token).map(({ id: _id, owner: _o, who: _w, under: _u, effects: _e, aim: _a, inside: _i, ...d }) => d),
        fog: packFog(m.fog), shades: packShades(m.shades),
      };
    },
    /** A saved scene, as a new map (right after the one they look at); every part checked as when it's made here. */
    async importScene(from: Seat | null, raw: any, who: string): Promise<string> {
      const seat = runner(from), { sessionId } = seat, t = await scenes.table(sessionId);
      if (!isSceneFile(raw)) throw invalid("That isn't a saved scene");
      if (t.maps.length >= LIMITS.maps) throw invalid("That's a lot of maps: delete some first");
      const list = (v: unknown, n: number): any[] => (Array.isArray(v) ? v.slice(0, n) : []);
      const m = emptyMap(nameLine(raw.name, LIMITS.mapName) || `Map ${t.maps.length + 1}`);
      if (raw.grid && typeof raw.grid === "object") m.grid = measured(cleanGrid(raw.grid), t.system.measures);
      if (isLight(raw.light)) m.light = raw.light;
      m.lights = cleanLights(raw.lights);
      m.entrance = entranceFrom(raw.entrance, cleanGrid(m.grid));
      m.exits = cleanExits(raw.exits, new Set()).map(e => ({ ...e, id: crypto.randomUUID() }));
      for (const p of list(raw.pictures, LIMITS.pictures)) { const pic = await pictureFrom(seat.who, p).catch(() => null); if (pic) m.pictures.push(pic); }
      m.walls = (await wallsFrom(seat.who, m, list(raw.walls, LIMITS.walls))).map(w => ({ ...w, id: crypto.randomUUID() }));
      m.fog = unpackFog(raw.fog);
      for (const layer of SHADES) m.shades[layer] = unpackFog(raw.shades?.[layer]);
      const key = personKey(seat.who);
      for (const d of list(raw.drawings, LIMITS.drawings)) {
        const { token: _t, ...clean } = cleanDrawing(d) ?? {} as any;
        if (clean.kind) m.drawings.push({ ...clean, under: true, id: crypto.randomUUID(), owner: key, who });
      }
      const all = await resources(sessionId);
      for (const x of list(raw.tokens, LIMITS.tokens)) {
        const asset = await cleanAsset(seat.who, x?.asset).catch(() => null);
        if (!asset || !/^(image|video)\//.test(asset.mime)) continue;
        const y: Token = { id: crypto.randomUUID(), asset, name: "", size: 1, x: 0, y: 0, res: {}, crop: cleanCrop({}), notes: "", ...cleanTokenPatch(x), owner: key, character: null };
        if (isTokenKind(x.kind) && x.kind !== "pc") y.kind = x.kind;
        if (x.hidden === true) y.hidden = true;
        sized(y, t.system.actions, all);
        await fog.cover(sessionId, m, y);
        m.tokens.set(y.id, y);
      }
      const here = t.maps.findIndex(x => x.id === seat.mapId);
      t.maps.splice(here < 0 ? t.maps.length : here + 1, 0, m);
      scenes.saveSoon(sessionId, m);
      return m.id;
    },

    /** Its monsters go too. Not where the players are, and not with their tokens on it. */
    async remove(from: Seat | null, id: unknown) {
      const { sessionId } = runner(from), m = await mapOf(sessionId, id), t = await scenes.table(sessionId);
      if (m.id === t.active) throw invalid("The players are on this map");
      for (const x of m.tokens.values()) if (await isPlayers(sessionId, x)) throw invalid(`${x.name || "A player's token"} is on this map: drag it to another one first`);
      for (const x of t.maps) if (x !== m && x.exits.some(e => e.to === m.id)) {        // they lead nowhere now
        x.exits = x.exits.map(e => (e.to === m.id ? { ...e, to: null } : e));
        scenes.saveSoon(sessionId, x);
        live.onMap(sessionId, x.id).toRunners.emit("exits:state", { exits: x.exits });
      }
      await scenes.removeMap(sessionId, m);
      await fight.release(sessionId);                            // what its monsters kept going
      await live.moveViewers(sessionId, m.id, t.active);
      live.onMap(sessionId, t.active).toRunners.emit("map:enter", await stateOf(sessionId, await scenes.of(sessionId), null));
      await tidy([...m.tokens.values()].map(x => x.character));
    },

    // -------------------------------------------------------------- the maps in the scene they look at
    async addPicture(from: Seat | null, raw: any) {
      const seat = runner(from), m = await scenes.at(seat);
      if (m.pictures.length >= LIMITS.pictures) throw invalid("That's a lot of maps in one scene: delete some first");
      m.pictures = [...m.pictures, await pictureFrom(seat.who, raw)];
      scenes.saveSoon(seat.sessionId, m);
      tellPictures(seat.sessionId, m);
    },
    async changePicture(from: Seat | null, id: unknown, patch: unknown, map?: unknown) {
      const seat = runner(from), { m, p } = await pictureOf(seat, id, map), changes = cleanPicturePatch(patch);
      if (changes.name === "") delete changes.name;
      const now = patched(p, changes), walls = followPicture(m.walls, m.pictures, p, now);      // its walls go with it
      // one backdrop per scene: the new one takes the old one's place
      m.pictures = m.pictures.map(x => (x === p ? now : now.backdrop && x.backdrop ? patched(x, { backdrop: false }) : x));
      scenes.saveSoon(seat.sessionId, m);
      tellPictures(seat.sessionId, m);
      if (walls !== m.walls) { m.walls = walls; await tellWalls(seat.sessionId, m); }
    },
    /** Right under `before` (null: on top of all). */
    async movePicture(from: Seat | null, id: unknown, before: unknown) {
      const seat = runner(from), { m, p } = await pictureOf(seat, id);
      if (id === before) return;
      const rest = m.pictures.filter(x => x !== p), at = rest.findIndex(x => x.id === before);
      m.pictures = at < 0 ? [...rest, p] : [...rest.slice(0, at), p, ...rest.slice(at)];
      scenes.saveSoon(seat.sessionId, m);
      tellPictures(seat.sessionId, m);
    },
    async removePicture(from: Seat | null, id: unknown) {
      const seat = runner(from), { m, p } = await pictureOf(seat, id);
      m.pictures = m.pictures.filter(x => x !== p);
      scenes.saveSoon(seat.sessionId, m);
      tellPictures(seat.sessionId, m);
    },

    /** Walls from a line or a stroke. */
    async addWalls(from: Seat | null, raw: unknown) {
      const seat = runner(from), m = await scenes.at(seat);
      const walls = await wallsFrom(seat.who, m, raw);
      if (!walls.length) return;
      if (m.walls.length + walls.length > LIMITS.walls) throw invalid("That's a lot of walls: erase some first");
      m.walls = [...m.walls, ...walls];
      await tellWalls(seat.sessionId, m);
    },
    /**
     * A door opened or closed: by those who run the table (who also lock it, break it, give it a body), or by a player with a
     * token of theirs beside it, when it isn't locked.
     */
    async door(seat: Seat | null, id: unknown, raw: unknown) {
      if (!seat) throw forbidden("Only those at the table can do that");
      const m = await scenes.at(seat), w = m.walls.find(x => x.id === id && x.door);
      if (!w?.door) throw notFound("That door is gone");
      const asked: any = raw && typeof raw === "object" ? raw : {};
      let door: Door;
      if (canManageMaps(seat.role)) {
        door = cleanDoor({ ...w.door, ...asked }) ?? {};
        if (asked.broken === false) { delete door.broken; if (asked.open !== true) delete door.open; }
        if (asked.open === false && !door.broken) delete door.open;
        if (asked.locked === false) delete door.locked;
        if (asked.token === null) delete door.token;
        for (const k of DOOR_LOOKS) {
          const look = k in asked ? (asked[k] === null ? undefined : await lookOf(seat.who, asked[k])) : w.door[k];
          if (look) door[k] = look;
        }
      } else {
        if (w.door.locked) throw forbidden("It's locked");
        if (w.door.broken) return;
        const key = personKey(seat.who), { width, height } = cleanGrid(m.grid), at = doorMiddle(w);
        const near = [...m.tokens.values()].some(t => canEditToken(seat.role, key, t)
          && Math.hypot((t.x + (t.size * width) / 2 - at.x) / width, (t.y + (t.size * height) / 2 - at.y) / height) <= DOOR_REACH + t.size / 2);
        if (!near) throw forbidden("Your token must be beside the door");
        door = { ...w.door };
        if (asked.open === true) door.open = true; else delete door.open;
      }
      m.walls = m.walls.map(x => (x === w ? { ...w, door } : x));
      await tellWalls(seat.sessionId, m);
    },
    async removeWalls(from: Seat | null, ids: unknown) {
      const seat = runner(from), m = await scenes.at(seat), gone = new Set(Array.isArray(ids) ? ids : []);
      const walls = m.walls.filter(w => !gone.has(w.id));
      if (walls.length === m.walls.length) return;
      m.walls = walls;
      await tellWalls(seat.sessionId, m);
    },
    /** Where players' tokens that come to the scene are put; null: around where they're sent. */
    async entrance(from: Seat | null, at: unknown) {
      const seat = runner(from), m = await scenes.at(seat);
      m.entrance = cleanArea(at);
      scenes.saveSoon(seat.sessionId, m);
      live.onMap(seat.sessionId, m.id).toRunners.emit("entrance:state", { at: m.entrance });
    },
    /** The areas that lead to the table's other scenes, all anew. */
    async exits(from: Seat | null, raw: unknown) {
      const seat = runner(from), m = await scenes.at(seat), { maps } = await scenes.table(seat.sessionId);
      m.exits = cleanExits(raw, new Set(maps.filter(x => x !== m).map(x => x.id)));
      scenes.saveSoon(seat.sessionId, m);
      live.onMap(seat.sessionId, m.id).toRunners.emit("exits:state", { exits: m.exits });
    },

    /** How much light there is on the map they look at. */
    async light(seat: Seat | null, light: unknown) {
      if (!seat || !canManageVision(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      if (!isLight(light)) throw invalid("Choose one of the options");
      const m = await scenes.at(seat);
      m.light = light;
      scenes.saveSoon(seat.sessionId, m);
      live.onMap(seat.sessionId, m.id).toRunners.emit("light:state", { light });
      await sight.check(seat.sessionId, m).finish();
    },

    /** The lights on the map they look at, all anew. Everyone there gets them: they're seen. */
    async lights(seat: Seat | null, raw: unknown) {
      if (!seat || !canManageVision(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      const m = await scenes.at(seat);
      m.lights = cleanLights(raw);
      scenes.saveSoon(seat.sessionId, m);
      live.onMap(seat.sessionId, m.id).toAll.emit("lights:state", { lights: m.lights });
      await sight.check(seat.sessionId, m).finish();
    },

    /** Everyone goes to that map, with these of the players' tokens. The fight where they were ends. */
    async show(from: Seat | null, id: unknown, bring: unknown, at: unknown) {
      const { sessionId } = runner(from), to = await mapOf(sessionId, id), t = await scenes.table(sessionId), old = await scenes.of(sessionId);
      if (old === to) return;
      const ids = new Set(Array.isArray(bring) ? bring : []), coming: Token[] = [];
      for (const x of old.tokens.values()) if (ids.has(x.id) && await isPlayers(sessionId, x)) coming.push(x);
      await fight.finish(sessionId, old);
      await carry(sessionId, old, to, coming, at);
      t.active = to.id;
      live.playersAt(sessionId, to.id);
      await live.moveViewers(sessionId, old.id, to.id);
      for (const key of new Set(live.players(sessionId, to.id).map(p => p.key))) {
        const state = await stateOf(sessionId, to, key);
        for (const p of live.players(sessionId, to.id)) if (p.key === key) p.emit("map:enter", state);
      }
      live.onMap(sessionId, to.id).toRunners.emit("map:enter", await stateOf(sessionId, to, null));
      scenes.saveSoon(sessionId, to);
    },

    /** One token, anyone's, to another map. */
    async send(from: Seat | null, tokenId: unknown, id: unknown, at: unknown) {
      const { sessionId } = runner(from), to = await mapOf(sessionId, id);
      const here = (await scenes.table(sessionId)).maps.find(m => m.tokens.has(textOf(tokenId))), x = here?.tokens.get(textOf(tokenId));
      if (!here || !x) throw notFound("That token is gone");
      if (here === to) return;
      if (to.tokens.size >= LIMITS.tokens) throw invalid("That map already has too many tokens");
      await carry(sessionId, here, to, [x], at);
      live.onMap(sessionId, here.id).toRunners.emit("token:removed", { id: x.id });
      live.onMap(sessionId, to.id).toRunners.emit("token:added", x);
      for (const m of [here, to]) await sight.check(sessionId, m).finish();
    },
  };
}
export type MapService = ReturnType<typeof createMapService>;
