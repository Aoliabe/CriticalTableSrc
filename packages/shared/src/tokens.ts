// Tokens on the table, and the resources they track (HP, Mana, Defense…).
import type { Effect } from "./fight";
import type { AssetMeta, Crop } from "./media";
import type { Blur, HpView } from "./monsters";
import type { Vision } from "./vision";

/**
 * A bar has a value and a maximum (HP); a value is one number (Defense). `target`: a roll with targets may change it (damage or
 * healing); those who run the table choose which.
 */
export type Resource = { id: number; name: string; color: string; kind: "bar" | "value"; target?: boolean;
  /** shown in every token card's head; the others are picked from its drop-down */
  pinned?: boolean;
  /** what effects, damage and costs do to it goes into the character's sheet too (HP); off, only the token changes (Defense) */
  sheet?: boolean };
/** A resource as it's being edited: no id yet when it's new. */
export type ResourceDraft = Omit<Resource, "id"> & { id?: number };
export type ResourceValue = { v: number | null; m: number | null };

/** A player's character; or someone, or something, of whoever runs the table. */
export const TOKEN_KINDS = ["pc", "npc", "monster"] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];
export const isTokenKind = (v: unknown): v is TokenKind => (TOKEN_KINDS as readonly unknown[]).includes(v);

export type Token = {
  id: string;
  asset: AssetMeta;
  name: string;
  /** in grid cells (1 = one square) */
  size: number;
  /** its size's name, where the system has sizes of its own (sizes.ts); "" or absent: a plain number of squares */
  sizeName?: string;
  /** what that size lent its resources, by id, to give back when it changes; `sizeTook`: what a penalty took of what a bar had */
  sizeGave?: Record<string, number>;
  sizeTook?: Record<string, number>;
  /** top-left corner, in table pixels */
  x: number;
  y: number;
  /** resource id -> value / max */
  res: Record<string, ResourceValue>;
  crop: Crop;
  notes: string;
  /** who controls it: "u:<userId>" or "g:<guestId>" */
  owner: string;
  /** what those who run the table say it is; absent: by whose it is, and whether it has a sheet */
  kind?: TokenKind;
  /** the user's character (and sheet) this token stands for */
  character?: number | null;
  /**
   * Set by the table's owner, admin or master: true = every player here may open the sheet, false = hidden
   * from them, null / absent = follow the character owner's own "visible to everyone" choice.
   */
  sheetShared?: boolean | null;
  /** changed only through effect:add, effect:remove and the turns going by */
  effects?: Effect[];
  /** only those who run the table know it's there (see `sees`) */
  hidden?: boolean;
  /** a monster under the fog of war: like hidden, as long as it is */
  fogged?: boolean;
  /** how far a character sees; absent: without limit */
  vision?: Vision | null;
  /** what players see of its HP; null / absent = what the table chose for monsters */
  hpView?: HpView | null;
  /** only on what players get: what they see instead of its resources */
  blur?: Blur | null;
  /** how it last rolled its initiative ("1d20+8") */
  initRoll?: string;
  /** fainted or dead, by the table's rules (System -> Damage): set by the server whenever its resources change */
  down?: "faint" | "dead" | null;
};

/** What someone sends to put a token on the table. */
export type NewToken = Pick<Token, "asset"> & Partial<Omit<Token, "id" | "asset" | "effects" | "initRoll" | "blur" | "fogged" | "vision" | "sizeGave" | "sizeTook">>;
/** What can be changed on a token; its kind, and who controls it, only by those who run the table. */
export type TokenPatch = Partial<Omit<Token, "id">>;

export type Point = { x: number; y: number };
