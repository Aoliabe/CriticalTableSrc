// The turn order, and the effects on tokens (blind, blessed…). No rules of any game: who's next, and for how long.
import { canEditToken, plays, runsTable, type Role } from "./roles";
import type { Token } from "./tokens";
import type { Spent } from "./turns";
import type { EffectUntil, Vars } from "./effectResources";
import type { Texts } from "./effectTexts";

export type Effect = {
  id: string;
  name: string;
  /** how many of its bearer's turns it still lasts; null = until someone takes it off */
  turns: number | null;
  /** who put it there */
  by: string;
  /** only who runs the table sees it (what a monster came with): never on what players get */
  secret?: true;
  /** the token (id) whose roll or trigger put it on: what the effect does "only for whoever put it on" goes by it (a mark) */
  src?: string;
  /** put on during the bearer's own turn, which doesn't count */
  fresh?: boolean;
  /** not counted in turns: it lasts until the fight ends, or until the token leaves the scene */
  until?: EffectUntil;
  /** what it gave its bearer's resources while it lasts (resource id -> amount), taken back when it ends */
  gave?: Record<string, number>;
  /** of a penalty to a bar: what it took from what the bar had then (resource id -> amount), given back when it ends */
  took?: Record<string, number>;
  /** it ends once what it gave is used up (a shield) */
  spent?: boolean;
  /** the values of whoever put it on that its formulas ask for ("5+%CHA"), by name in lower case: kept as they were then */
  vars?: Vars;
  /** the words its parameters of words were told ("Elemento": fogo), by name in lower case (effectTexts.ts) */
  texts?: Texts;
  /** what its bearer pays at the end of each of their turns to keep it going (resource id -> amount); it ends when they can't */
  upkeep?: Record<string, number>;
  /** the kept area (drawing id) it goes with: the area goes when it ends, and it ends when the area goes */
  area?: string;
  /** a kept area (drawing id) it came from that works only inside: its "each turn" changes skip turns its bearer is out of it; it ends when the area goes */
  within?: string;
  /** on whoever keeps a cast going: the name of the table's hold it counts as (System -> Effects "Held by the caster"; "": none), and what it keeps ends with it */
  hold?: string;
  /** the effect on its caster that keeps it going (its id): it ends once no token at the table has that one */
  held?: string;
  /** the effect that brought it (its "includes"): it ends with that one */
  from?: string;
  /** the DC of the action that put it on: its triggers' saves use it when they have none of their own */
  dc?: number;
  /** a reaction's: its bearer's defense is that much higher while it lasts (System -> Rolls "Reactions that raise the defense last") */
  guard?: number;
  /** an action's uses (its "uses"): `left` of `n`, for each round (until its bearer's next turn), scene or day */
  uses?: Uses;
};
/** How often an action may be used: each round, scene or day. */
export const USES_PER = ["round", "scene", "day"] as const;
export type UsesPer = (typeof USES_PER)[number];
export type Uses = { n: number; left: number; per: UsesPer };
export const USES_MAX = 99;
/** The effect that counts an action's uses on its token: "◷ Fúria". */
export const usesName = (label: string) => `◷ ${label.replace(/\s+/g, " ").trim()}`.slice(0, 24);

/** Someone in the turn order: a token, once. */
export type Fighter = { id: string; init: number | null };
export type Fight = {
  order: Fighter[];
  /** whose turn it is; null before it begins */
  turn: string | null;
  /** 0 before it begins */
  round: number;
  /** what each token used of its turn (System -> Turn economy), by token id; a token's is cleared as its turn begins */
  spent?: Record<string, Spent>;
};
export const noFight = (): Fight => ({ order: [], turn: null, round: 0 });

type AnyRole = Role | string | null | undefined;
/** Begins and ends it, orders it, goes back. */
export const canRunFight = runsTable;
/** Rolls for a token, and ends its turn. */
export const canActFor = canEditToken;
/** Puts an effect on any token. */
export const canAddEffects = plays;
/** Takes it off: whoever put it there, or may change the token. */
export const canRemoveEffect = (role: AnyRole, key: string, token: Pick<Token, "owner">, effect: Pick<Effect, "by">) =>
  canEditToken(role, key, token) || (plays(role) && effect.by === key);

/** "blind (2)" */
export const effectText = (e: Pick<Effect, "name" | "turns" | "texts">) => {
  const name = e.texts && Object.keys(e.texts).length ? `${e.name} [${Object.values(e.texts).join(" · ")}]` : e.name;   // "Proteção [fogo]"
  return e.turns === null ? name : `${name} (${e.turns})`;
};
/** Whether an effect ends with the fight: it counts turns, or lasts until then. */
export const endsWithFight = (e: Pick<Effect, "turns" | "until">) => e.turns !== null || e.until === "fight";
