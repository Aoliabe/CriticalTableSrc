// sight.service.ts — which tokens each player sees: not the hidden ones, nor monsters under the fog, nor (if their characters don't
// see without limit) monsters out of sight. It knows what's on each player's screen, and tells them what comes and goes.
import {
  LIGHTS, MOST_VISION, carriedLights, effectZones, cellsSeen, identityOf, inSight, litFor, shadesIn, isMonster, personKey, seesHidden, sightStoppedBy, unseen, visionOf,
  type Eye, type Fight, type Light, type Role, type Token,
} from "@criticaltable/shared";
import type { Live, Player } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { Access } from "../sessions/access";
import type { TokenViews } from "../tokens/tokens.view";
import type { Scene, SceneStore } from "./scene.store";

export type SightNeeds = {
  scenes: SceneStore;
  access: Access;
  live: Live;
  views: Pick<TokenViews, "forPlayers">;
  /** the turn order without those */
  order(fight: Fight, hidden: (id: string) => boolean): Fight;
};

/** What a player has. */
type Screen = { map: string; ids: Set<string>; fight: string; eyes: string };

/** What changed on the screens. */
export type Check = {
  /** That token is only now coming to that person. */
  isNew(key: string, id: string): boolean;
  /** Sends what came. */
  finish(): Promise<void>;
};

export function createSightService({ scenes, access, live, views, order }: SightNeeds) {
  /** Of those who have tokens: it decides which ones are monsters. By table, then person. */
  const roles = new Map<string, Map<string, Role | null>>();
  const screens = new Map<string, Map<string, Screen>>();
  /** What those who run the table were told about a map. */
  const overview = new Map<string, string>();

  function at<T>(all: Map<string, Map<string, T>>, sessionId: string): Map<string, T> {
    let m = all.get(sessionId);
    if (!m) all.set(sessionId, m = new Map());
    return m;
  }
  async function ready(sessionId: string) {
    const known = at(roles, sessionId);
    for (const { owner } of await scenes.allTokensOf(sessionId)) {
      if (known.has(owner)) continue;
      const role = await access.roleOf(sessionId, identityOf(owner));
      if (!known.has(owner)) known.set(owner, role);
    }
  }
  const isCharacter = (sessionId: string, t: Token) => !isMonster(t, roles.get(sessionId)?.get(t.owner));
  /** The master's lights there, and those tokens carry through their effects (a torch). */
  const lightsOf = (sessionId: string, scene: Scene) => {
    const carried = carriedLights(scene.tokens.values(), scenes.peek(sessionId)?.system.effects ?? [], scene.grid);
    return carried.length ? [...scene.lights, ...carried] : scene.lights;
  };
  /** Light, twilight or darkness the effects make (a kept area's, darkness around a bearer): it overrules the rest. */
  const zonesOf = (sessionId: string, scene: Scene) => effectZones(scene.drawings, scene.tokens.values(), scenes.peek(sessionId)?.system.effects ?? [], scene.grid);

  // ---------------------------------------------------------------- what someone sees
  /** The characters someone sees with; null: without limit. Whoever has none there (or null) sees what the party sees. */
  function eyesOf(sessionId: string, scene: Scene, key: string | null): Eye[] | null {
    if (key !== null && scenes.peek(sessionId)?.spectatorsSeeAll && roles.get(sessionId)?.get(key) === "spectator") return null;
    const party = [...scene.tokens.values()].filter(t => !unseen(t) && isCharacter(sessionId, t));
    const mine = key === null || scenes.peek(sessionId)?.sharedSight ? [] : party.filter(t => t.owner === key);
    const zones = zonesOf(sessionId, scene), painted = [...new Set([...shadesIn(scene.shades), ...zones.map(z => z.level)])].filter(l => l !== scene.light);
    const eyes: Eye[] = [], lights = lightsOf(sessionId, scene);
    for (const t of mine.length ? mine : party) {
      const { vision: standard, effects: book = [] } = scenes.peek(sessionId)?.system ?? {}, far = (l: Light) => cellsSeen(t, l, scene.grid, standard, book), cells = far(scene.light);
      if (cells === null && !sightStoppedBy(scene.walls).length && painted.every(l => far(l) === null)) return null;
      const lit = litFor(t, scene.light, lights, scene.grid, standard, painted, book);
      eyes.push({ id: t.id, cells: cells ?? MOST_VISION, ...(lit && { lit }) });       // walls: nobody sees through them, however far they see
    }
    return eyes.length ? eyes : null;
  }
  function viewOf(sessionId: string, scene: Scene, key: string | null) {
    const eyes = eyesOf(sessionId, scene, key), lights = lightsOf(sessionId, scene), zones = zonesOf(sessionId, scene);
    const sees = (t: Token) => !unseen(t) && (!eyes || isCharacter(sessionId, t) || inSight(eyes, id => scene.tokens.get(id), scene.grid, t, sightStoppedBy(scene.walls), lights, scene.light, scene.shades, zones));
    return {
      eyes, sees,
      tokens: () => [...scene.tokens.values()].filter(sees),
      fight: () => order(scene.fight, id => { const t = scene.tokens.get(id); return !!t && !sees(t); }),
    };
  }

  // ---------------------------------------------------------------- telling them
  /** The players at that map whose screen is known, by person. */
  function present(sessionId: string, scene: Scene) {
    const by = new Map<string, { screen: Screen; players: Player[] }>();
    for (const p of live.players(sessionId, scene.id)) {
      const screen = screens.get(sessionId)?.get(p.key);
      if (screen?.map !== scene.id) continue;                   // still entering
      const have = by.get(p.key);
      if (have) have.players.push(p); else by.set(p.key, { screen, players: [p] });
    }
    return by;
  }
  /** The turn order, to those for whom it's another one now. */
  function tellFight(sessionId: string, scene: Scene) {
    for (const [key, { screen, players }] of present(sessionId, scene)) {
      const fight = viewOf(sessionId, scene, key).fight(), text = JSON.stringify(fight);
      if (text === screen.fight) continue;
      screen.fight = text;
      for (const p of players) p.emit("fight:state", fight);
    }
  }

  /** After anything that may change who sees what on a map. What goes, goes at once; `finish` brings what came. */
  function check(sessionId: string, scene: Scene): Check {
    const fresh = new Map<string, Set<string>>();
    for (const [key, { screen, players }] of present(sessionId, scene)) {
      const view = viewOf(sessionId, scene, key), ids = new Set(view.tokens().map(t => t.id));
      const eyes = JSON.stringify(view.eyes), other = eyes !== screen.eyes;
      screen.eyes = eyes;
      for (const p of players) {
        if (other) p.emit("sight:state", { eyes: view.eyes });
        for (const id of screen.ids) if (!ids.has(id)) p.emit("token:removed", { id });
      }
      const came = [...ids].filter(id => !screen.ids.has(id));
      if (came.length) fresh.set(key, new Set(came));
      screen.ids = ids;
    }
    const eyes = eyesOf(sessionId, scene, null), text = JSON.stringify(eyes);
    if (overview.get(scene.id) !== text) {
      overview.set(scene.id, text);
      live.onMap(sessionId, scene.id).toRunners.emit("sight:state", { eyes });
    }
    return {
      isNew: (key, id) => !!fresh.get(key)?.has(id),
      async finish() {
        if (fresh.size) {
          const ids = new Set([...fresh.values()].flatMap(s => [...s])), tokens = [...scene.tokens.values()].filter(t => ids.has(t.id));
          const seen = await views.forPlayers(sessionId, tokens);
          for (const [key, { screen, players }] of present(sessionId, scene))
            for (const t of seen) if (fresh.get(key)?.has(t.id) && screen.ids.has(t.id)) for (const p of players) p.emit("token:added", t);
        }
        tellFight(sessionId, scene);
      },
    };
  }

  /** The lights (a torch) and the vision its effects give a token, to tell whether who sees what may change with them. */
  const carriedBy = (sessionId: string, scene: Scene, t: Token) => {
    const book = scenes.peek(sessionId)?.system.effects ?? [], at = { ...t, x: 0, y: 0 };
    return JSON.stringify([LIGHTS.map(l => visionOf(t, l, scenes.peek(sessionId)?.system.vision, book)), carriedLights([at], book, scene.grid), effectZones([], [at], book, scene.grid)]);
  };

  const service = {
    check, tellFight, isCharacter,

    /** A token's effects are about to change by `patch`: after it, who sees what again, when a light or their vision came or went with them. */
    async lit(sessionId: string, scene: Scene, t: Token, effects: Token["effects"]) {
      if (carriedBy(sessionId, scene, t) === carriedBy(sessionId, scene, { ...t, effects })) return () => Promise.resolve();
      return () => check(sessionId, scene).finish();
    },

    /** Everything on a map, as a player gets it; their screen has it from now on. */
    async enter(sessionId: string, scene: Scene, key: string): Promise<{ tokens: Token[]; fight: Fight; eyes: Eye[] | null }> {
      for (;;) {
        await ready(sessionId);
        if (!at(roles, sessionId).has(key)) at(roles, sessionId).set(key, await access.roleOf(sessionId, identityOf(key)));      // spectators may see more
        const ids = (v: Token[]) => v.map(t => t.id).join(), before = viewOf(sessionId, scene, key).tokens();
        const tokens = await views.forPlayers(sessionId, before), view = viewOf(sessionId, scene, key), now = view.tokens();
        if (ids(now) !== ids(before)) continue;                 // one came or went meanwhile: once more
        const fight = view.fight(), { eyes } = view;
        at(screens, sessionId).set(key, { map: scene.id, ids: new Set(now.map(t => t.id)), fight: JSON.stringify(fight), eyes: JSON.stringify(eyes) });
        return { tokens, fight, eyes };
      }
    },
    /** What the party sees, for those who run the table. */
    async party(sessionId: string, scene: Scene): Promise<Eye[] | null> {
      await ready(sessionId);
      return eyesOf(sessionId, scene, null);
    },
    async fightOf(sessionId: string, scene: Scene, key: string): Promise<Fight> {
      await ready(sessionId);
      return viewOf(sessionId, scene, key).fight();
    },

    /** The players who have that token on their screen. */
    knowers(sessionId: string, mapId: string, id: string): Player[] {
      return live.players(sessionId, mapId).filter(p => {
        const s = screens.get(sessionId)?.get(p.key);
        return s?.map === mapId && s.ids.has(id);
      });
    },
    /** What they can't see isn't there for them. */
    sees: (seat: Pick<Seat, "sessionId" | "role" | "who">, scene: Scene, t: Token) =>
      seesHidden(seat.role) || viewOf(seat.sessionId, scene, personKey(seat.who)).sees(t),
    partySees: (sessionId: string, scene: Scene, t: Token) => viewOf(sessionId, scene, null).sees(t),

    /** What someone is at the table (null: nothing any more). */
    know(sessionId: string, key: string, role: Role | null) {
      const known = at(roles, sessionId), t = scenes.peek(sessionId);
      const had = known.get(key);
      if (had === role && known.has(key)) return;
      known.set(key, role);
      if (had !== undefined && seesHidden(had) !== seesHidden(role)) screens.get(sessionId)?.delete(key);      // they ask for everything again
      const scene = t?.maps.find(m => m.id === t.active);
      if (scene) void check(sessionId, scene).finish().catch(err => console.error("Who sees what:", err));
    },

    /** What players may see of the tokens themselves changed. */
    async refresh(sessionId: string) {
      const scene = await scenes.of(sessionId);
      for (const key of new Set(live.players(sessionId, scene.id).map(p => p.key))) {
        const { tokens } = await service.enter(sessionId, scene, key);
        for (const p of live.players(sessionId, scene.id)) if (p.key === key) p.emit("token:all", { tokens });
      }
    },
  };
  return service;
}
export type SightService = ReturnType<typeof createSightService>;
