// Dice skins: pictures painted on the faces of 3D dice. An account owns skins and picks one; the server sends that skin
// with its throws. Free skins belong to everyone; event skins can be claimed while their event runs, and are kept after.
// The picture is apps/web/assets/Dice/<file>.

export type DiceSkin = {
  id: string; name: string;
  /** the PNG in apps/web/assets/Dice (256x256 works well; keep the detail near the middle, triangle faces cut the corners) */
  file: string;
  /** the numbers' color over it */
  ink: string;
  /** everyone has it */
  free?: boolean;
  /** anyone logged in may claim it between these dates (ISO, from inclusive, until exclusive); kept after */
  claim?: { event: string; from: string; until: string };
};

export const DICE_SKINS: DiceSkin[] = [
  { id: "mare", name: "Maré Tempestuosa", file: "MareTempestuosa.png", ink: "#f4f1e6", free: true },
  { id: "mare-soft", name: "Maré Tempestuosa (translúcida)", file: "MareTempestuosaTransparent.png", ink: "#f4f1e6", free: true },
  // Castelo Celeste, e.g.:
  // { id: "celeste-x", name: "…", file: "CelesteX.png", ink: "#1c1a17", claim: { event: "Castelo Celeste", from: "2026-12-10", until: "2027-01-10" } },
];

export const diceSkin = (id: string | null | undefined) => DICE_SKINS.find((s) => s.id === id);
export const canClaim = (s: DiceSkin, now = new Date()) =>
  !!s.claim && now >= new Date(s.claim.from) && now < new Date(s.claim.until);

/** GET /api/dice-skins: what this account can pick (owned or free), what it can claim now, and its pick. */
export type MyDiceSkins = { owned: string[]; claimable: string[]; chosen: string | null };
