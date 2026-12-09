// diceSkins.ts — the dice skins an account owns (user_dice_skins), the one it picked (users.dice_skin), claiming event skins.
import { Router } from "express";
import { DICE_SKINS, canClaim, diceSkin, type MyDiceSkins } from "@criticaltable/shared";
import type { Db } from "../../core/db";
import { invalid, forbidden } from "../../core/errors";
import { bodyOf, requireAuth, route, userOf } from "../../core/http";

export function createDiceSkins(db: Db) {
  const ownedIds = async (userId: number) =>
    (await db.rows("SELECT skin_id FROM user_dice_skins WHERE user_id = ?", [userId])).map((r: any) => r.skin_id as string);
  /** owned: free ones, and those in the table that are still in the catalog */
  const owned = async (userId: number) => {
    const mine = new Set(await ownedIds(userId));
    return DICE_SKINS.filter((s) => s.free || mine.has(s.id)).map((s) => s.id);
  };
  const known = (id: unknown) => { const s = typeof id === "string" ? diceSkin(id) : undefined; if (!s) throw invalid("Unknown dice skin"); return s; };

  return {
    async mine(userId: number): Promise<MyDiceSkins> {
      const have = await owned(userId);
      const row = await db.row("SELECT dice_skin FROM users WHERE user_id = ?", [userId]);
      const chosen = row?.dice_skin && have.includes(row.dice_skin) ? row.dice_skin as string : null;
      return { owned: have, claimable: DICE_SKINS.filter((s) => canClaim(s) && !have.includes(s.id)).map((s) => s.id), chosen };
    },
    /** null: plain dice */
    async choose(userId: number, id: unknown) {
      if (id !== null) { const s = known(id); if (!(await owned(userId)).includes(s.id)) throw forbidden("You don't have that dice skin"); }
      await db.run("UPDATE users SET dice_skin = ? WHERE user_id = ?", [id, userId]);
    },
    async claim(userId: number, id: unknown) {
      const s = known(id);
      if (!canClaim(s)) throw forbidden("That dice skin can't be claimed now");
      await db.run("INSERT IGNORE INTO user_dice_skins (user_id, skin_id) VALUES (?, ?)", [userId, s.id]);
    },
    /** Gives a skin (admin, prizes); kept even if it isn't claimable. */
    async give(userId: number, id: string) {
      await db.run("INSERT IGNORE INTO user_dice_skins (user_id, skin_id) VALUES (?, ?)", [userId, known(id).id]);
    },
    /** The skin their throws carry, if they still have it. */
    async thrownBy(userId: number | undefined) {
      return userId ? (await this.mine(userId)).chosen : null;
    },
  };
}
export type DiceSkins = ReturnType<typeof createDiceSkins>;

export function diceSkinRoutes({ skins }: { skins: DiceSkins }) {
  const r = Router();
  r.get("/dice-skins", requireAuth, route(async (_req, res) => { res.json(await skins.mine(userOf(res))); }));
  r.post("/dice-skins/choose", requireAuth, route(async (req, res) => {
    await skins.choose(userOf(res), bodyOf(req).id ?? null);
    res.json(await skins.mine(userOf(res)));
  }, "Internal error choosing the dice skin"));
  r.post("/dice-skins/claim", requireAuth, route(async (req, res) => {
    await skins.claim(userOf(res), bodyOf(req).id);
    res.json(await skins.mine(userOf(res)));
  }, "Internal error claiming the dice skin"));
  return r;
}
