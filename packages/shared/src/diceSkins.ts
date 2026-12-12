// Dice skins: pictures painted on the faces of 3D dice. The admin page keeps the catalog (table dice_skins; pictures are
// files of apps/web/assets/Dice) and offers skins; an account gets offered ones (or is given them) and picks one; the
// server sends that skin's look with its throws.

/** How a skin paints a die. */
export type SkinLook = {
  /** a PNG in apps/web/assets/Dice */
  file: string;
  /** the numbers' color over it */
  ink: string;
  /** 10–100: below 100 the dice color shows through */
  opacity: number;
  /** the numbers' font, a file of apps/web/assets/Dice/fonts (none: the default font) */
  font?: string | null;
  /** 10–100: the numbers' opacity */
  inkOpacity?: number;
  /** a glass body (none: plain): where the picture is see-through (opacity, its own transparency) the table bends through */
  glass?: SkinGlass | null;
};

/** Glass, each 0–100 unless said: how much light passes (refract), how much it bends (ior, 100–233 → 1.00–2.33),
 *  the tint and how much more of it thick parts show (thick), a glow and its color, frost (a blur) and color fringes; see = how much of the live screen shows through the clear parts. */
export type SkinGlass = { refract: number; ior: number; tint: string; thick: number; glow: number; glowColor: string; frost: number; fringe: number; see: number };
export const GLASS_DEFAULT: SkinGlass = { refract: 90, ior: 150, tint: "#ffffff", thick: 0, glow: 0, glowColor: "#ffffff", frost: 0, fringe: 0, see: 0 };

/** A glass setting as sent (or stored), each number kept in range; null if it isn't one. */
export function cleanGlass(raw: unknown): SkinGlass | null {
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { return null; } }
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const n = (k: keyof SkinGlass, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(b[k] ?? GLASS_DEFAULT[k]) || 0)));
  const c = (k: "tint" | "glowColor") => (typeof b[k] === "string" && SKIN_COLOR.test(b[k] as string) ? (b[k] as string) : GLASS_DEFAULT[k]);
  return { refract: n("refract", 0, 100), ior: n("ior", 100, 233), tint: c("tint"), thick: n("thick", 0, 100), glow: n("glow", 0, 100), glowColor: c("glowColor"), frost: n("frost", 0, 100), fringe: n("fringe", 0, 100), see: n("see", 0, 100) };
}

export type DiceSkin = SkinLook & {
  id: string; name: string;
  /** a picture of the name (apps/web/assets/claimDice); none: the name as text */
  nameFile: string | null;
  /** the name painted in a gradient between these colors (none: plain text) */
  nameFrom: string | null; nameTo: string | null;
  /** shown under "Get more" */
  offered: boolean;
  /** offered up to this day (YYYY-MM-DD, inclusive); none: no end */
  offerUntil: string | null;
};

/** GET /api/dice-skins */
export type MyDiceSkins = { owned: (DiceSkin & { gotAt: string })[]; offered: DiceSkin[]; chosen: string | null };

export const SKIN_ID = /^[a-z0-9-]{1,40}$/;
export const SKIN_COLOR = /^#[0-9a-f]{6}$/i;
