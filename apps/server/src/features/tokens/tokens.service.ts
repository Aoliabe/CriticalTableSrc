// tokens.service.ts — tokens on the table. They live in the session's scene; images travel by their SHA-256.
import crypto from "crypto";
import {
  LIMITS, canAddTokens, canEditToken, canHide, canManageVision, canShareSheets, cleanCrop, cleanGrid, cleanMonsterEffects, cleanVision, crosses, movesStoppedBy, identityOf, isHpView, isTokenKind, kindOf, personKey, playEffects, plays, runsTable, seesHidden,
  type AssetMeta, type Identity, type MonsterEffect, type Point, type Resource, type Token, type TokenPatch, type TurnUse,
} from "@criticaltable/shared";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Seat } from "../../core/socket";
import type { Scene, SceneStore } from "../scene/scene.store";
import type { SightService } from "../scene/sight.service";
import type { Access } from "../sessions/access";
import { cleanPatch, cleanPoints, resized, sized } from "./tokens.rules";

export type TokenNeeds = {
  scenes: SceneStore;
  access: Access;
  /** checks a file someone puts on the table */
  cleanAsset(who: Identity, raw: unknown): Promise<AssetMeta>;
  characters: {
    /** one of theirs: their own, or a guest's tutorial pick */
    isOwn(who: Identity, characterId: unknown): Promise<boolean>;
    /** the token's picture, for a character that has none */
    takePicture(characterId: unknown, lib: unknown, crop: unknown): Promise<void>;
    /** one made for a monster's token becomes its owner's like any other */
    keep(id: number): Promise<void>;
  };
  sight: Pick<SightService, "enter" | "sees" | "know" | "isCharacter">;
  /** the table's resources: its sizes may change them */
  resources(sessionId: string): Promise<Resource[]>;
  fog: { cover(sessionId: string, scene: Scene, t: Token): Promise<boolean> };
  /** a token is leaving the table */
  gone(sessionId: string, scene: Scene, id: string): Promise<void>;
  /** told once it's off the table: what it kept going ends */
  left?(sessionId: string, scene: Scene, t: Token): Promise<void>;
  /** puts on it what a monster comes with, before it's on the table */
  wear?(sessionId: string, t: Token, by: Identity, effects: MonsterEffect[]): Promise<void>;
  /** a move costs part of the token's turn: throws when it may not; call what it returns once it moved */
  turn?(seat: Seat, scene: Scene, t: Token, use: TurnUse, to?: Point): Promise<() => Promise<void>>;
};

export function createTokenService({ scenes, access, cleanAsset, characters, sight, fog, resources, gone, left, wear, turn }: TokenNeeds) {
  const mayEdit = (seat: Seat, t: Token) => canEditToken(seat.role, personKey(seat.who), t);
  /** What they can't see isn't there for them. */
  const find = async (seat: Seat | null, id: string) => {
    const scene = seat && await scenes.at(seat), t = scene?.tokens.get(id);
    return seat && scene && t && sight.sees(seat, scene, t) ? { scene, t } : null;
  };

  async function picture(who: Identity, raw: unknown): Promise<AssetMeta> {
    const asset = await cleanAsset(who, raw);
    if (!/^(image|video)\//.test(asset.mime)) throw invalid("Tokens must be an image or a video");
    return asset;
  }

  /** Someone who may control it, and what they are. */
  async function controller(sessionId: string, raw: unknown) {
    const key = typeof raw === "string" ? raw : "", role = key ? await access.roleOf(sessionId, identityOf(key)) : null;
    if (!role || !plays(role)) throw notFound("Nobody here to control it");
    return { key, role };
  }

  return {
    /** On the map they look at (it may come before they've sat down). */
    async list(sessionId: string, who: Identity, mapId?: string): Promise<Token[]> {
      const role = await access.belongs(sessionId, who);
      const scene = await scenes.at({ sessionId, role, mapId });
      return seesHidden(role) ? [...scene.tokens.values()] : (await sight.enter(sessionId, scene, personKey(who))).tokens;
    },

    async add(seat: Seat | null, raw: any): Promise<{ scene: Scene; token: Token }> {
      if (!seat || !canAddTokens(seat.role)) throw forbidden("You can't add tokens at this table");
      const asset = await picture(seat.who, raw?.asset);
      const scene = await scenes.at(seat), { tokens } = scene;
      if (tokens.size >= LIMITS.tokens) throw invalid("This table already has too many tokens");
      const t: Token = {
        id: crypto.randomUUID(),
        asset,
        name: "", size: 1, x: 0, y: 0, res: {}, crop: cleanCrop({}), notes: "",
        ...cleanPatch(raw),
        owner: personKey(seat.who),
        character: (await characters.isOwn(seat.who, raw.character)) ? raw.character : null,
      };
      if (t.sizeName !== undefined) sized(t, (await scenes.table(seat.sessionId)).system.actions, await resources(seat.sessionId));
      let role = seat.role;
      if (runsTable(seat.role)) {
        if (isTokenKind(raw.kind)) t.kind = raw.kind;
        if (raw.owner && raw.owner !== t.owner && t.kind === "pc") ({ key: t.owner, role } = await controller(seat.sessionId, raw.owner));
        if (raw.hidden === true && runsTable(role)) t.hidden = true;
      } else t.kind = "pc";       // a player's is a character, also once they've left and nobody knows their role
      if (!t.kind && t.character) t.kind = "pc";
      sight.know(seat.sessionId, t.owner, role);
      const worn = runsTable(seat.role) ? cleanMonsterEffects(raw.effects) : [];
      if (worn.length) await wear?.(seat.sessionId, t, seat.who, worn);
      await fog.cover(seat.sessionId, scene, t);
      tokens.set(t.id, t);
      scenes.saveSoon(seat.sessionId, scene);
      if (t.character && t.kind === "pc") await characters.keep(t.character);
      if (t.character && t.asset?.lib) await characters.takePicture(t.character, t.asset.lib, t.crop);
      return { scene, token: t };
    },

    /** Returns what actually changed. */
    async update(seat: Seat | null, id: string, patch: any): Promise<{ changes: TokenPatch; scene: Scene; token: Token }> {
      const found = await find(seat, id);
      if (!seat || !found) throw notFound("That token is gone");
      const { scene, t } = found;
      if (!mayEdit(seat, t)) throw forbidden("You can only change your own tokens");
      const asked = patch && typeof patch === "object" ? patch : {};
      const changes = cleanPatch(asked);
      // walls stop tokens, unless those who run the table move them
      if (!runsTable(seat.role) && movesStoppedBy(scene.walls).length && (changes.x !== undefined || changes.y !== undefined)) {
        const { width: w, height: h } = cleanGrid(scene.grid), mid = (x: number, y: number) => ({ x: x + (t.size * w) / 2, y: y + (t.size * h) / 2 });
        if (crosses(mid(t.x, t.y), mid(changes.x ?? t.x, changes.y ?? t.y), movesStoppedBy(scene.walls))) throw invalid("A wall is in the way");
      }
      const moves = (changes.x !== undefined && changes.x !== t.x) || (changes.y !== undefined && changes.y !== t.y);
      const paid = moves && turn ? await turn(seat, scene, t, "move", { x: changes.x ?? t.x, y: changes.y ?? t.y }) : null;
      // show / hide the sheet to everyone at this table: only the table's owner, admins and master
      if ("sheetShared" in asked) {
        if (!canShareSheets(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
        changes.sheetShared = typeof asked.sheetShared === "boolean" ? asked.sheetShared : null;
      }
      if (runsTable(seat.role) && ("kind" in asked || "owner" in asked)) {
        const me = personKey(seat.who);
        let key = t.owner, role = await access.roleOf(seat.sessionId, identityOf(t.owner));
        if ("owner" in asked) ({ key, role } = asked.owner === me ? { key: me, role: seat.role } : await controller(seat.sessionId, asked.owner));
        let kind = isTokenKind(asked.kind) ? asked.kind : kindOf(t, role);
        if (role && !runsTable(role)) { if ("owner" in asked || kind === "pc") kind = "pc"; else [key, role] = [me, seat.role]; }      // of a player's it can only be a character
        Object.assign(changes, { kind, owner: key });
        if (role && !runsTable(role)) Object.assign(changes, { hidden: false, hpView: null });
        sight.know(seat.sessionId, key, role);
      }
      const ownerRole = () => access.roleOf(seat.sessionId, identityOf(changes.owner ?? t.owner));
      if ("hidden" in asked) {
        if (!seesHidden(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
        changes.hidden = asked.hidden === true;
        if (changes.hidden && !t.hidden && !canHide(seat.role, await ownerRole()))
          throw forbidden("A player's token can't be hidden");
      }
      if ("hpView" in asked) {
        if (!canHide(seat.role, await ownerRole())) throw forbidden("That's only for monsters");
        changes.hpView = isHpView(asked.hpView) ? asked.hpView : null;
      }
      if ("vision" in asked) {
        if (!canManageVision(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
        if (!sight.isCharacter(seat.sessionId, t)) throw forbidden("That's only for characters");
        changes.vision = cleanVision(asked.vision);
      }
      // a new picture for the token (same rules as when it's added)
      if ("asset" in asked) changes.asset = await picture(seat.who, asked.asset);
      // link / unlink a character sheet: you can only link one of your own characters
      if ("character" in asked) {
        if (asked.character !== null && !(await characters.isOwn(seat.who, asked.character)))
          throw forbidden("You can only link your own characters");
        changes.character = asked.character;
      }
      if (changes.sizeName !== undefined || ((t.sizeName || t.sizeOwn) && (changes.res || changes.size !== undefined))) {
        const { system } = await scenes.table(seat.sessionId);
        resized(t, changes, system.actions, await resources(seat.sessionId), playEffects(system));
      }
      // a monster's own character isn't lost when it's unlinked, or when the token becomes a player character's
      const stood = t.character;
      Object.assign(t, changes);
      if (stood && ((changes.character !== undefined && changes.character !== stood) || changes.kind === "pc")) await characters.keep(stood);
      await paid?.();
      if (await fog.cover(seat.sessionId, scene, t)) changes.fogged = !!t.fogged;
      scenes.saveSoon(seat.sessionId, scene);
      if ((changes.asset || changes.character) && t.character && t.asset?.lib) await characters.takePicture(t.character, t.asset.lib, t.crop);
      return { changes, scene, token: t };
    },

    /** Those of them still there, all or none; null when they were gone already. */
    async remove(seat: Seat | null, ids: string[]): Promise<{ scene: Scene; removed: Token[] } | null> {
      if (!seat) return null;
      const scene = await scenes.at(seat);
      const removed = [...new Set(ids)].map(id => scene.tokens.get(id)).filter((t): t is Token => !!t && sight.sees(seat, scene, t));
      if (!removed.length) return null;
      if (!removed.every(t => mayEdit(seat, t))) throw forbidden("You can only remove your own tokens");
      // whose turn it is goes last: the turn passes on once, to someone who stays
      const turnLast = [...removed].sort((a, b) => Number(a.id === scene.fight.turn) - Number(b.id === scene.fight.turn));
      for (const t of turnLast) {
        await gone(seat.sessionId, scene, t.id);                // while it's still known whether it was hidden
        scene.tokens.delete(t.id);
      }
      scenes.saveSoon(seat.sessionId, scene);
      for (const t of removed) await left?.(seat.sessionId, scene, t);
      return { scene, removed };
    },

    /** The ruler while someone moves a token: shown to the others, never stored. No points = hide it. */
    async measure(seat: Seat | null, id: string, points: unknown): Promise<{ token: Token; points: Point[] }> {
      const t = (await find(seat, id))?.t;
      if (!seat || !t || !mayEdit(seat, t)) throw forbidden("You can only move your own tokens");
      return { token: t, points: cleanPoints(points) };
    },
  };
}
export type TokenService = ReturnType<typeof createTokenService>;
