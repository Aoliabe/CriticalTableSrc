// diceSkins.ts — the dice skin catalog (dice_skins, kept from the admin page), the skins an account has (user_dice_skins),
// the one it picked (users.dice_skin). Pictures are files of apps/web/assets/Dice.
import { promises as fs } from "fs";
import { Router } from "express";
import { cleanGlass, SKIN_COLOR, SKIN_ID, type DiceSkin, type MyDiceSkins, type SkinLook } from "@criticaltable/shared";
import type { Db } from "../../core/db";
import { forbidden, invalid, notFound } from "../../core/errors";
import { bodyOf, requireAuth, route, userOf } from "../../core/http";

const columns = (t = "") => `${t}skin_id AS id, ${t}name, ${t}file, ${t}ink, ${t}opacity, ${t}font, ${t}ink_opacity AS inkOpacity, ${t}name_file AS nameFile, ${t}name_from AS nameFrom, ${t}name_to AS nameTo,
  ${t}glass, ${t}offered, DATE_FORMAT(${t}offer_until, '%Y-%m-%d') AS offerUntil`;
const COLUMNS = columns();
const toSkin = (r: any): DiceSkin => ({ ...r, offered: !!r.offered, glass: cleanGlass(r.glass) });
const OPEN = "offered = 1 AND (offer_until IS NULL OR offer_until >= CURDATE())";
type Log = (adminId: number, action: string, target: string, note?: string) => Promise<void>;

export function createDiceSkins({ db, dir, namesDir, log }: { db: Db; dir: string; namesDir: string; log: Log }) {
  const fonts = async () => (await fs.readdir(`${dir}/fonts`).catch(() => [] as string[])).filter((f) => /\.(woff2?|ttf|otf)$/i.test(f)).sort();
  const pngs = async (d: string) => (await fs.readdir(d).catch(() => [] as string[])).filter((f) => /\.png$/i.test(f)).sort();
  const files = () => pngs(dir), names = () => pngs(namesDir);
  const one = async (id: unknown): Promise<DiceSkin> => {
    const r = typeof id === "string" ? await db.row(`SELECT ${COLUMNS} FROM dice_skins WHERE skin_id = ?`, [id]) : null;
    if (!r) throw notFound("Unknown dice skin");
    return toSkin(r);
  };
  const accountOf = async (who: unknown) => {
    const w = String(who ?? "").trim();
    const r = w ? await db.row("SELECT user_id AS id, display_name AS name FROM users WHERE email = ? OR display_name = ?", [w.toLowerCase(), w]) : null;
    if (!r) throw notFound("No account with that email or name");
    return r as { id: number; name: string };
  };

  return {
    async mine(userId: number): Promise<MyDiceSkins> {
      const owned = (await db.rows(
        `SELECT ${columns("s.")},
                DATE_FORMAT(u.got_at, '%Y-%m-%d') AS gotAt
           FROM user_dice_skins u JOIN dice_skins s ON s.skin_id = u.skin_id WHERE u.user_id = ? ORDER BY u.got_at`, [userId])).map(toSkin) as MyDiceSkins["owned"];
      const have = new Set(owned.map((s) => s.id));
      const offered = (await db.rows(`SELECT ${COLUMNS} FROM dice_skins WHERE ${OPEN} ORDER BY created_at`)).map(toSkin).filter((s) => !have.has(s.id));
      const picked = (await db.row("SELECT dice_skin FROM users WHERE user_id = ?", [userId]))?.dice_skin;
      return { owned, offered, chosen: have.has(picked) ? picked : null };
    },
    /** null: plain dice */
    async choose(userId: number, id: unknown) {
      if (id !== null && !(await db.row("SELECT 1 AS yes FROM user_dice_skins WHERE user_id = ? AND skin_id = ?", [userId, id])))
        throw forbidden("You don't have that dice skin");
      await db.run("UPDATE users SET dice_skin = ? WHERE user_id = ?", [id, userId]);
    },
    async claim(userId: number, id: unknown) {
      if (typeof id !== "string" || !(await db.row(`SELECT 1 AS yes FROM dice_skins WHERE skin_id = ? AND ${OPEN}`, [id])))
        throw forbidden("That dice skin isn't offered now");
      await db.run("INSERT IGNORE INTO user_dice_skins (user_id, skin_id) VALUES (?, ?)", [userId, id]);
      await db.run("UPDATE users SET dice_skin = ? WHERE user_id = ?", [id, userId]);       // a new skin is picked right away
    },
    /** The look their throws carry, if they picked a skin they have. */
    async thrownBy(userId: number | undefined): Promise<SkinLook | null> {
      if (!userId) return null;
      const r = await db.row(`SELECT s.file, s.ink, s.opacity, s.font, s.ink_opacity, s.glass FROM users u JOIN user_dice_skins o ON o.user_id = u.user_id AND o.skin_id = u.dice_skin
                              JOIN dice_skins s ON s.skin_id = o.skin_id WHERE u.user_id = ?`, [userId]);
      return r ? { file: r.file, ink: r.ink, opacity: r.opacity, font: r.font, inkOpacity: r.ink_opacity, glass: cleanGlass(r.glass) } : null;
    },

    // ---------------------------------------------------------------- the admin page
    async catalog() {
      const skins = (await db.rows(`SELECT ${COLUMNS}, (SELECT COUNT(*) FROM user_dice_skins o WHERE o.skin_id = s.skin_id) AS owners
                                      FROM dice_skins s ORDER BY created_at`)).map((r: any) => ({ ...toSkin(r), owners: Number(r.owners) }));
      return { skins, files: await files(), names: await names(), fonts: await fonts() };
    },
    async save(adminId: number, raw: unknown) {
      const b = (raw ?? {}) as Record<string, unknown>;
      const id = String(b.id ?? "").trim().toLowerCase(), name = String(b.name ?? "").trim().slice(0, 60), file = String(b.file ?? "");
      const color = (c: unknown) => (typeof c === "string" && SKIN_COLOR.test(c) ? c : null);
      const until = typeof b.offerUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.offerUntil) ? b.offerUntil : null;
      if (!SKIN_ID.test(id)) throw invalid("Id: lowercase letters, digits and dashes");
      if (!name) throw invalid("Give it a name");
      if (!(await files()).includes(file)) throw invalid("Pick a picture of apps/web/assets/Dice");
      const nameFile = typeof b.nameFile === "string" && b.nameFile ? b.nameFile : null;
      if (nameFile && !(await names()).includes(nameFile)) throw invalid("Pick a name picture of apps/web/assets/claimDice");
      const opacity = Math.min(100, Math.max(10, Math.round(Number(b.opacity) || 100)));
      const glass = cleanGlass(b.glass);
      const font = typeof b.font === "string" && b.font ? b.font : null;
      if (font && !(await fonts()).includes(font)) throw invalid("Pick a font of apps/web/assets/Dice/fonts");
      const inkOpacity = Math.min(100, Math.max(10, Math.round(Number(b.inkOpacity) || 100)));
      await db.run(`INSERT INTO dice_skins (skin_id, name, file, ink, opacity, font, ink_opacity, glass, name_file, name_from, name_to, offered, offer_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE name = VALUES(name), file = VALUES(file), ink = VALUES(ink), opacity = VALUES(opacity), font = VALUES(font), ink_opacity = VALUES(ink_opacity), glass = VALUES(glass), name_file = VALUES(name_file),
                      name_from = VALUES(name_from), name_to = VALUES(name_to), offered = VALUES(offered), offer_until = VALUES(offer_until)`,
        [id, name, file, color(b.ink) ?? "#f4f1e6", opacity, font, inkOpacity, glass ? JSON.stringify(glass) : null, nameFile, color(b.nameFrom), color(b.nameTo), b.offered === true ? 1 : 0, until]);
      await log(adminId, "dice skin saved", id, b.offered === true ? `offered${until ? ` until ${until}` : ""}` : "not offered");
    },
    /** Out of the catalog, and out of every account that had it. */
    async remove(adminId: number, id: unknown) {
      const s = await one(id);
      await db.transaction(async (tx) => {
        await tx.run("DELETE FROM user_dice_skins WHERE skin_id = ?", [s.id]);
        await tx.run("UPDATE users SET dice_skin = NULL WHERE dice_skin = ?", [s.id]);
        await tx.run("DELETE FROM dice_skins WHERE skin_id = ?", [s.id]);
      });
      await log(adminId, "dice skin removed", s.id);
    },
    async give(adminId: number, who: unknown, id: unknown) {
      const [a, s] = [await accountOf(who), await one(id)];
      await db.run("INSERT IGNORE INTO user_dice_skins (user_id, skin_id) VALUES (?, ?)", [a.id, s.id]);
      await log(adminId, "dice skin given", a.name, s.id);
      return a.name;
    },
    async take(adminId: number, who: unknown, id: unknown) {
      const [a, s] = [await accountOf(who), await one(id)];
      await db.run("DELETE FROM user_dice_skins WHERE user_id = ? AND skin_id = ?", [a.id, s.id]);
      await db.run("UPDATE users SET dice_skin = NULL WHERE user_id = ? AND dice_skin = ?", [a.id, s.id]);
      await log(adminId, "dice skin taken", a.name, s.id);
      return a.name;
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
  }, "Internal error getting the dice skin"));
  return r;
}
