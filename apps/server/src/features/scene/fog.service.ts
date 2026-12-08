// fog.service.ts — the fog of war on a map. Monsters under it aren't sent to players; players' tokens always are. Also the twilight
// and darkness painted with the same tools (`layer`), which change how far characters see there.
import {
  SHADES, canManageFog, cleanFogOp, drawFog, identityOf, isMonster, isShade, isTokenCovered, packFog,
  type Fog, type Shade, type FogMask, type FogOp, type Role, type Token,
} from "@criticaltable/shared";
import { forbidden, invalid } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { Access } from "../sessions/access";
import type { Scene, SceneStore } from "./scene.store";
import type { SightService } from "./sight.service";

export type FogNeeds = {
  scenes: SceneStore;
  access: Access;
  live: Live;
  sight: Pick<SightService, "check">;
};

const UNDOS = 30;

export function createFogService({ scenes, access, live, sight }: FogNeeds) {
  /** What it was before each thing drawn, newest last (only while the server runs); by map and layer. */
  const past = new Map<string, { group?: string; mask: FogMask | null }[]>();

  function runner(seat: Seat | null): Seat {
    if (!seat || !canManageFog(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
    return seat;
  }

  /** Sets whether a token is under the fog; true if that changed. */
  async function cover(sessionId: string, scene: Scene, t: Token, roles = new Map<string, Role | null>()): Promise<boolean> {
    const was = !!t.fogged;
    let now = isTokenCovered(scene.fog, scene.grid, t);
    if (now && !was) {
      if (!roles.has(t.owner)) roles.set(t.owner, await access.roleOf(sessionId, identityOf(t.owner)));
      now = isMonster(t, roles.get(t.owner)) && isTokenCovered(scene.fog, scene.grid, t);      // where it is by now
    }
    if (now) t.fogged = true; else delete t.fogged;
    return was !== now;
  }

  /** After the fog or the grid changed: who's under it now. */
  async function review(sessionId: string, scene: Scene) {
    const map = live.onMap(sessionId, scene.id), roles = new Map<string, Role | null>();
    for (const t of [...scene.tokens.values()])
      if (await cover(sessionId, scene, t, roles)) map.toRunners.emit("token:updated", { id: t.id, patch: { fogged: !!t.fogged } });
    scenes.saveSoon(sessionId, scene);
    await sight.check(sessionId, scene).finish();
  }

  function put(scene: Scene, layer: Shade | undefined, mask: FogMask | null) {
    if (layer) scene.shades = { ...scene.shades, [layer]: mask }; else scene.fog = mask;
  }

  return {
    cover, review,

    /** For someone who lost track of them: the fog, then each shade. */
    async get(seat: Seat | null): Promise<{ fog: Fog | null; layer?: Shade }[]> {
      if (!seat) throw forbidden("You're not at this table");
      const scene = await scenes.at(seat);
      return [{ fog: packFog(scene.fog) }, ...SHADES.map(layer => ({ fog: packFog(scene.shades[layer]), layer }))];
    },

    /** Returns the drawing as everyone gets it. */
    async draw(from: Seat | null, raw: unknown): Promise<FogOp> {
      const seat = runner(from), op = cleanFogOp(raw);
      if (!op) throw invalid("That can't be drawn");
      const scene = await scenes.at(seat), key = `${scene.id}|${op.layer ?? "fog"}`, steps = past.get(key) ?? [];
      const before = op.layer ? scene.shades[op.layer] : scene.fog;
      if (!op.group || steps[steps.length - 1]?.group !== op.group) past.set(key, [...steps, { group: op.group, mask: before }].slice(-UNDOS));
      put(scene, op.layer, drawFog(before, op));
      live.onMap(seat.sessionId, scene.id).toAll.emit("fog:op", op);       // also to whoever drew it: the same order for everyone
      await review(seat.sessionId, scene);
      return op;
    },

    async undo(from: Seat | null, raw?: unknown) {
      const seat = runner(from), scene = await scenes.at(seat), layer = isShade(raw) ? raw : undefined;
      const key = `${scene.id}|${layer ?? "fog"}`, steps = past.get(key), step = steps?.[steps.length - 1];
      if (!step) throw invalid("There's nothing to undo");
      past.set(key, steps!.slice(0, -1));
      put(scene, layer, step.mask);
      live.onMap(seat.sessionId, scene.id).toAll.emit("fog:state", { fog: packFog(step.mask), ...(layer && { layer }) });
      await review(seat.sessionId, scene);
    },
  };
}
export type FogService = ReturnType<typeof createFogService>;
