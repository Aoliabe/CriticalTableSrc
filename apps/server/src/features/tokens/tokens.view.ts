// tokens.view.ts — tokens as players get them: without a monster's exact HP and notes. Those who run the table get them whole.
import { downOf, downs, forKind, forSheet, identityOf, kindOf, namedFor, playersToken, TOKEN_KINDS, type Resource, type Role, type SheetChange, type Token, type TokenKind, type TokenPatch } from "@criticaltable/shared";
import type { Live, Player } from "../../core/live";
import type { SceneStore } from "../scene/scene.store";
import type { Access } from "../sessions/access";

export type ViewNeeds = {
  scenes: SceneStore;
  access: Access;
  live: Live;
  /** all the table's resources */
  resources(sessionId: string): Promise<Resource[]>;
  /** the players who have that token on their screen */
  knowers(sessionId: string, mapId: string, id: string): Player[];
  /** told once a token fainted or died */
  fell?(sessionId: string, mapId: string, t: Token): Promise<void>;
};

const SENSITIVE: (keyof TokenPatch)[] = ["res", "sizeGave", "sizeTook", "notes", "initRoll", "hpView", "character", "kind", "owner"];
/** Whether players may have to get something else. */
export const sensitive = (patch: TokenPatch) => SENSITIVE.some(k => k in patch) || !!patch.effects?.some(e => e.secret);

export function createTokenViews({ scenes, access, live, resources, knowers, fell }: ViewNeeds) {
  async function forPlayers(sessionId: string, tokens: Token[]): Promise<Token[]> {
    const roles = new Map<string, Role | null>();
    for (const owner of new Set(tokens.map(t => t.owner))) roles.set(owner, await access.roleOf(sessionId, identityOf(owner)));
    const all = (await resources(sessionId)).filter(r => r.kind === "bar"), { monsterHp } = await scenes.table(sessionId);
    const bars = Object.fromEntries(TOKEN_KINDS.map(k => [k, forKind(all, k).map(r => r.id)])) as Record<TokenKind, number[]>;
    return tokens.map(t => playersToken(t, monsterHp, roles.get(t.owner), bars[kindOf(t, roles.get(t.owner))]));
  }

  /** Fainted or dead by the table's rules (System -> Damage), as its resources are now; null: neither. */
  async function downNow(sessionId: string, t: Token) {
    const { system } = await scenes.table(sessionId);
    if (!downs(system.targets)) return null;
    return downOf(t, system.targets, kindOf(t, await access.roleOf(sessionId, identityOf(t.owner))), await resources(sessionId));
  }

  const views = {
    forPlayers,

    /** The table's resources (`all`), as each token has them by its kind: `of` only its own, `named` all with the others nameless (`namedFor`). */
    async resourcesOf(sessionId: string) {
      const all = await resources(sessionId), roles = new Map<string, Role | null>();
      if (all.some(r => r.for))
        for (const owner of new Set((await scenes.table(sessionId)).maps.flatMap(m => [...m.tokens.values()].map(t => t.owner))))
          roles.set(owner, await access.roleOf(sessionId, identityOf(owner)));
      const kind = (t: Token) => kindOf(t, roles.get(t.owner));
      return { all, of: (t: Token) => forKind(all, kind(t)), named: (t: Token) => namedFor(all, kind(t)) };
    },

    /** After a change to its resources (or what it is): whether it fainted, died or came back. Put on it and in `patch`; true when it changed. */
    async settle(sessionId: string, t: Token, patch: TokenPatch): Promise<boolean> {
      if (!("res" in patch) && !("kind" in patch) && !("owner" in patch)) return false;
      const down = await downNow(sessionId, t);
      if ((t.down ?? null) === down) return false;
      if (down) t.down = down; else delete t.down;
      patch.down = down;
      return true;
    },

    /** The table's rules for fainting and dying changed: every token on its maps as they say now. */
    async resettle(sessionId: string) {
      for (const m of (await scenes.table(sessionId)).maps) for (const t of m.tokens.values()) {
        const patch: TokenPatch = { res: t.res };
        if (!(await views.settle(sessionId, t, patch))) continue;
        scenes.saveSoon(sessionId, m);
        live.onMap(sessionId, m.id).toRunners.emit("token:updated", { id: t.id, patch: { down: patch.down } });
        await views.tellPlayers(sessionId, m.id, t, { down: patch.down });
        await views.downed(sessionId, m.id, t);
      }
    },

    /** A change as players get it. */
    async patch(sessionId: string, t: Token, patch: TokenPatch): Promise<TokenPatch> {
      const [seen] = await forPlayers(sessionId, [t]);
      const rest: TokenPatch = Object.fromEntries(Object.entries(patch).filter(([k]) => k === "character" || k === "kind" || k === "owner" || !SENSITIVE.includes(k as keyof TokenPatch)));
      if (rest.effects) rest.effects = seen!.effects ?? [];
      return { ...rest, res: seen!.res, notes: seen!.notes, blur: seen!.blur ?? null, ...(seen!.initRoll ? { initRoll: seen!.initRoll } : {}),
        ...(seen!.sizeGave ? { sizeGave: seen!.sizeGave, sizeTook: seen!.sizeTook } : {}) };
    },

    /** The players who see it hear of a change; not those for whom `skip` says so. */
    async tellPlayers(sessionId: string, mapId: string, t: Token, patch: TokenPatch, skip: (p: Player) => boolean = () => false) {
      const who = () => knowers(sessionId, mapId, t.id).filter(p => !skip(p));
      if (!who().length) return;
      const seen = sensitive(patch) ? await views.patch(sessionId, t, patch) : patch;
      for (const p of who()) p.emit("token:updated", { id: t.id, patch: seen });
    },

    /**
     * Everyone who may know hears of a change the table itself made. `sheet`: what of it goes into the token's character sheet
     * (resources whose changes do, `all`), written there by one connection only.
     */
    async tell(sessionId: string, mapId: string, t: Token, patch: TokenPatch, sheet?: SheetChange, all: Resource[] = []) {
      const changed = await views.settle(sessionId, t, patch);
      live.onMap(sessionId, mapId).toRunners.emit("token:updated", { id: t.id, patch });
      await views.tellPlayers(sessionId, mapId, t, patch);
      const change = t.character ? forSheet(sheet, all) : null;
      if (change) (await live.writer(sessionId, t.owner))?.emit("token:sheet", { id: t.id, change });
      if (changed) await views.downed(sessionId, mapId, t);
    },

    /** Once everyone heard whether a token fell: what it kept going may end. */
    async downed(sessionId: string, mapId: string, t: Token) { if (t.down) await fell?.(sessionId, mapId, t); },
  };
  return views;
}
export type TokenViews = ReturnType<typeof createTokenViews>;
