// The table chat and its dice rolls.
import type { Targeted } from "./targets";
import type { SkinLook } from "./diceSkins";

/** `extra`: rolled because the one before it exploded. `rerolled`: rolled again; the next die is what it became. */
export type Die = { value: number; kept: boolean; extra?: true; rerolled?: true };
/**
 * `keep`: the modifiers as written after the dice ("r1!kh3"). `fate`: Fate dice, each −1, 0 or +1 (`sides` is 3).
 * `fails`: in a pool, each die showing this or less takes a success away.
 */
export type RollPart =
  | { kind: "dice"; sign: 1 | -1; count: number; sides: number; keep: string | null; rolls: Die[]; subtotal: number; fate?: true; fails?: number }
  | { kind: "number"; sign: 1 | -1; value: number };
export type Roll = { expression: string; label: string; parts: RollPart[]; total: number; /** what the total was multiplied by */ times?: number; goal?: Goal; /** what it did to its targets */ targeted?: Targeted; /** not rolled: each die at its highest, lowest or middle */ fixed?: "max" | "min" | "avg"; /** math (* / ^ brackets): parts are only the dice, the expression says how they combine */ math?: true };
/** What it was rolled against. `each`: the dice that reach it are counted, and that's the total. */
export type Goal = { op: "<=" | ">="; value: number; each?: true; passed: boolean };

/** A name written after an "@", and whose it is. */
export type Mention = { name: string; /** "u:<userId>" or "g:<guestId>" */ key: string };

export type ChatMessage = {
  id: number;
  /** "" when the table itself says it */
  author: string;
  name: string;
  /** event: something that happened ("Goblin: blind") */
  kind: "text" | "roll" | "event";
  body: string;
  result: Roll | null;
  mentions: Mention[];
  /** only for those who run the table: about something hidden, or a secret roll */
  private?: boolean;
  /** thrown as 3D dice, in this color ("#rrggbb") and the thrower's dice skin; live only, not kept */
  dice3d?: { color: string; skin?: SkinLook };
  /** ISO date */
  at: string;
};
