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
};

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
