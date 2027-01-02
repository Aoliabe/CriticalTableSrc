// Tokens on the table, and the resources they track (HP, Mana, Defense…).
import type { MonsterEffect } from "./bestiary";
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
  sheet?: boolean;
  /** the kinds of token that have it (a troop's size: monsters only); absent: all of them. The others keep its value, unseen and unused */
  for?: TokenKind[] };
/** A resource as it's being edited: no id yet when it's new. */
export type ResourceDraft = Omit<Resource, "id"> & { id?: number };
export type ResourceValue = { v: number | null; m: number | null };
/** Whether a token has anything of it to show. Not a bar of 0 of 0 (a spell slot of a level it doesn't have yet); a spent one, 0 of 3, yes. */
export const holdsResource = (r: Pick<Resource, "kind">, v: ResourceValue | undefined): v is ResourceValue =>
  !!v && (v.v !== null || v.m !== null) && !(r.kind === "bar" && v.m === 0 && !v.v);

/** A player's character; or someone, or something, of whoever runs the table. */
export const TOKEN_KINDS = ["pc", "npc", "monster"] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];
export const isTokenKind = (v: unknown): v is TokenKind => (TOKEN_KINDS as readonly unknown[]).includes(v);
/** Some of the kinds, in order; undefined when it's all of them (or none, which would be of no use). */
export function someKinds(raw: unknown): TokenKind[] | undefined {
  const kinds = Array.isArray(raw) ? TOKEN_KINDS.filter(k => raw.includes(k)) : [];
  return kinds.length && kinds.length < TOKEN_KINDS.length ? kinds : undefined;
}
/** Those of them that tokens of a kind have. */
export const forKind = <R extends { for?: TokenKind[] }>(all: R[], kind: TokenKind): R[] => all.filter(r => !r.for || r.for.includes(kind));
/**
 * All of them, those that tokens of a kind don't have without a name: no rule or effect (they go by name) finds them, while what
 * an effect gave through one before (kept by id) is still given back.
 */
export const namedFor = <R extends { name: string; for?: TokenKind[] }>(all: R[], kind: TokenKind): R[] =>
  (all.some(r => r.for && !r.for.includes(kind)) ? all.map(r => (!r.for || r.for.includes(kind) ? r : { ...r, name: "" })) : all);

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
  /** while an effect moves its size: the size it has without it, to go back to */
  sizeOwn?: { size: number; sizeName: string } | null;
  /** top-left corner, in table pixels */
  x: number;
  y: number;
  /** resource id -> value / max */
  res: Record<string, ResourceValue>;
  crop: Crop;
  /** its picture already has a border: the table draws none around it */
  ownBorder?: boolean;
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
export type NewToken = Pick<Token, "asset"> & Partial<Omit<Token, "id" | "asset" | "effects" | "initRoll" | "blur" | "fogged" | "vision" | "sizeGave" | "sizeTook" | "sizeOwn">>
  /** what a monster comes with (its bestiary's), put on it as it's placed by who runs the table */
  & { effects?: MonsterEffect[] };
/** What can be changed on a token; its kind, and who controls it, only by those who run the table. */
export type TokenPatch = Partial<Omit<Token, "id">>;

export type Point = { x: number; y: number };
