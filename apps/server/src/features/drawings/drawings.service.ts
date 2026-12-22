// drawings.service.ts — what's drawn on the maps. Everyone who plays may draw, and takes away their own; those who run the table, any.
import crypto from "crypto";
import { LIMITS, canDraw, canErase, cleanDrawing, personKey, runsTable, seesDrawing, type AreaAim, type Drawing, type Token } from "@criticaltable/shared";
import { textOf } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Hears, Live, Player } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { Scene, SceneStore } from "../scene/scene.store";

export type DrawingNeeds = {
  scenes: SceneStore; live: Live;
  /** the players who have that token on their screen */
  knowers(sessionId: string, mapId: string, id: string): Player[];
  /** what they can't see isn't there for them */
  sees(seat: Seat, scene: Scene, t: Token): boolean;
  /** told which drawings went, however they went (the effects kept with an area end with it) */
  gone?(sessionId: string, scene: Scene, ids: string[]): Promise<void>;
  /** a kept area holding effects came, went or moved: their light, twilight or darkness may change who sees what */
  zoned?(sessionId: string, scene: Scene): Promise<void>;
};

export function createDrawingService({ scenes, live, knowers, sees, gone: told, zoned }: DrawingNeeds) {
  const holds = (ds: readonly Drawing[]) => ds.some(d => d.effects?.length);
  function player(seat: Seat | null): Seat {
    if (!seat || !canDraw(seat.role)) throw forbidden("Spectators can't draw");
    return seat;
  }
  /** Those who may know of it: of what follows a token, only those who see that. */
  function hears(sessionId: string, scene: Scene, d: Pick<Drawing, "secret" | "token">): Hears {
    const map = live.onMap(sessionId, scene.id);
    if (d.secret) return map.toRunners;
    if (!d.token) return map.toAll;
    return { emit: (event, ...data) => { map.toRunners.emit(event, ...data); for (const p of knowers(sessionId, scene.id, d.token!)) p.emit(event, ...data); } };
  }
  function seesIt(seat: Seat, scene: Scene, d: Drawing) {
    const t = d.token ? scene.tokens.get(d.token) : undefined;
    return seesDrawing(seat.role, d) && (!d.token || (!!t && sees(seat, scene, t)));
  }
  /** The token something is to follow. */
  function followed(seat: Seat, scene: Scene, id: unknown): string | undefined {
    if (id === undefined || id === null) return undefined;
    const t = scene.tokens.get(textOf(id));
    if (!t || !sees(seat, scene, t)) throw notFound("That token is gone");
    return t.id;
  }
  /** Takes away those of them this person may. */
  async function erase(seat: Seat, which: (d: Drawing) => boolean) {
    const scene = await scenes.at(seat), key = personKey(seat.who);
    const gone = scene.drawings.filter(d => which(d) && canErase(seat.role, key, d) && (d.owner === key || seesIt(seat, scene, d)));
    if (!gone.length) return;
    scene.drawings = scene.drawings.filter(d => !gone.includes(d));
    scenes.saveSoon(seat.sessionId, scene);
    for (const secret of [false, true]) {
      const ids = gone.filter(d => !!d.secret === secret).map(d => d.id);
      if (ids.length) hears(seat.sessionId, scene, { secret }).emit("draw:removed", { ids });
    }
    await told?.(seat.sessionId, scene, gone.map(d => d.id));
    if (holds(gone)) await zoned?.(seat.sessionId, scene);
  }

  return {
    /** `who`: their name */
    async add(from: Seat | null, raw: unknown, who: string) {
      const seat = player(from), drawing = cleanDrawing(raw), scene = await scenes.at(seat);
      if (!drawing) throw invalid("That can't be drawn");
      if (scene.drawings.length >= LIMITS.drawings) throw invalid("That's a lot of drawings: take some away first");
      const runs = runsTable(seat.role), { secret, ...rest } = drawing;
      followed(seat, scene, rest.token);
      const d: Drawing = { ...rest, ...(secret && runs ? { secret } : {}), ...(runs ? { under: true } : {}), id: crypto.randomUUID(), owner: personKey(seat.who), who };
      scene.drawings = [...scene.drawings, d];
      scenes.saveSoon(seat.sessionId, scene);
      hears(seat.sessionId, scene, d).emit("draw:added", d);
    },
    /** Elsewhere, or (areas) another size; `token`: what it follows from now on. */
    async move(from: Seat | null, id: unknown, points: unknown, token: unknown) {
      const seat = player(from), scene = await scenes.at(seat), d = scene.drawings.find(x => x.id === id);
      if (!d || !seesIt(seat, scene, d)) throw notFound("That's gone already");
      if (!canErase(seat.role, personKey(seat.who), d)) throw forbidden("You can only move your own");
      const { token: _, ...free } = d, moved = cleanDrawing({ ...free, points }), follows = d.kind === "free" ? undefined : followed(seat, scene, token);
      if (!moved || (d.kind === "free" && moved.points.length !== d.points.length)) throw invalid("It can't go there");
      const now: Drawing = { ...free, points: moved.points, ...(follows ? { token: follows } : {}) };
      scene.drawings = scene.drawings.map(x => (x === d ? now : x));
      scenes.saveSoon(seat.sessionId, scene);
      if (d.token !== now.token) hears(seat.sessionId, scene, d).emit("draw:removed", { ids: [d.id] });      // not all of them may see it now
      hears(seat.sessionId, scene, now).emit("draw:added", now);
      if (holds([now])) await zoned?.(seat.sessionId, scene);
    },
    /** As this person sees them. */
    async list(seat: Seat | null): Promise<Drawing[]> {
      if (!seat) throw forbidden("You're not at this table");
      const scene = await scenes.at(seat);
      return scene.drawings.filter(d => seesIt(seat, scene, d));
    },
    /** A token is leaving the table, and what follows it. */
    async forget(sessionId: string, scene: Scene, id: string) {
      const gone = scene.drawings.filter(d => d.token === id);
      if (!gone.length) return;
      scene.drawings = scene.drawings.filter(d => d.token !== id);
      scenes.saveSoon(sessionId, scene);
      for (const d of gone) hears(sessionId, scene, d).emit("draw:removed", { ids: [d.id] });
      await told?.(sessionId, scene, gone.map(d => d.id));
      if (holds(gone)) await zoned?.(sessionId, scene);
    },
    /** A kept area that went with what kept it (its caster stopped paying for it). */
    async drop(sessionId: string, scene: Scene, id: string) {
      const d = scene.drawings.find(x => x.id === id);
      if (!d) return;
      scene.drawings = scene.drawings.filter(x => x !== d);
      scenes.saveSoon(sessionId, scene);
      hears(sessionId, scene, d).emit("draw:removed", { ids: [d.id] });
      await told?.(sessionId, scene, [d.id]);
      if (holds([d])) await zoned?.(sessionId, scene);
    },
    /** The rolls of a kept area that wait for tokens to come in (those with none left wait no more). */
    aim(sessionId: string, scene: Scene, id: string, aims: AreaAim[]) {
      const d = scene.drawings.find(x => x.id === id);
      if (!d) return;
      const aim = aims.filter(a => a.wait.length || a.but), { aim: _was, ...rest } = d, now: Drawing = { ...rest, ...(aim.length ? { aim } : {}) };
      scene.drawings = scene.drawings.map(x => (x === d ? now : x));
      scenes.saveSoon(sessionId, scene);
      hears(sessionId, scene, now).emit("draw:added", now);
    },
    /** A kept area's roll: the effects it holds, shown on it along with those of the cast's other steps. `inside`: they work only inside it, and these tokens are in it. */
    hold(sessionId: string, scene: Scene, id: string, effects: string[], inside?: string[]) {
      const d = scene.drawings.find(x => x.id === id);
      if (!d) return;
      const { effects: _was, inside: _in, ...rest } = d, all = [...new Set([...(_was ?? []), ...effects])].slice(0, 8), within = _in ?? inside;
      const now: Drawing = { ...rest, ...(all.length ? { effects: all } : {}), ...(within ? { inside: within } : {}) };
      scene.drawings = scene.drawings.map(x => (x === d ? now : x));
      scenes.saveSoon(sessionId, scene);
      hears(sessionId, scene, now).emit("draw:added", now);
      if (JSON.stringify(_was ?? []) !== JSON.stringify(now.effects ?? [])) void zoned?.(sessionId, scene);
    },
    /** The tokens in a kept area whose effects work only inside it, as its owner's (or a master's) browser sees them. */
    async inside(from: Seat | null, id: unknown, tokens: unknown) {
      const seat = player(from), scene = await scenes.at(seat), d = scene.drawings.find(x => x.id === textOf(id));
      if (!d?.inside) return;
      if (d.owner !== personKey(seat.who) && !runsTable(seat.role)) throw forbidden("That area isn't yours");
      const ids = [...new Set((Array.isArray(tokens) ? tokens : []).map(x => textOf(x)))].filter(x => scene.tokens.has(x)).slice(0, LIMITS.tokens);
      if (ids.length === d.inside.length && ids.every(x => d.inside!.includes(x))) return;
      const now: Drawing = { ...d, inside: ids };
      scene.drawings = scene.drawings.map(x => (x === d ? now : x));
      scenes.saveSoon(seat.sessionId, scene);
      hears(seat.sessionId, scene, now).emit("draw:added", now);
    },
    async remove(from: Seat | null, id: unknown) { await erase(player(from), d => d.id === id); },
    /** One's own; those who run the table may take away everyone's. */
    async clear(from: Seat | null, all: boolean) {
      const seat = player(from), key = personKey(seat.who);
      await erase(seat, d => all || d.owner === key);
    },
  };
}
export type DrawingService = ReturnType<typeof createDrawingService>;
