// What players get of a monster's HP and notes. The backend sends them no more than this.
import { runsTable } from "./roles";
import type { Token, TokenKind } from "./tokens";

/** Exact numbers, bars without numbers, a word for how it's doing, or nothing. */
export const HP_VIEWS = ["numbers", "bars", "words", "nothing"] as const;
export type HpView = (typeof HP_VIEWS)[number];
export const DEFAULT_HP_VIEW: HpView = "words";
export const isHpView = (v: unknown): v is HpView => (HP_VIEWS as readonly unknown[]).includes(v);

export const CONDITIONS = ["Down", "Near death", "Badly wounded", "Wounded", "Hurt", "Unhurt"] as const;
export type Condition = (typeof CONDITIONS)[number];
/** Instead of the numbers. */
export type Blur = { as: Exclude<HpView, "numbers">; condition?: Condition };

type AnyRole = string | null | undefined;
/** Of those who run the table (or who left), and nobody's character: a monster, or an NPC. */
export const isMonster = (t: Pick<Token, "character" | "kind">, ownerRole: AnyRole) => kindOf(t, ownerRole) !== "pc";
/** A player's is always a character. */
export const kindOf = (t: Pick<Token, "character" | "kind">, ownerRole: AnyRole): TokenKind =>
  ownerRole && !runsTable(ownerRole) ? "pc" : t.kind ?? (t.character ? "pc" : "monster");

/** Its own choice, or the table's for monsters. A player's token is always exact. */
export const hpViewOf = (t: Pick<Token, "character" | "kind" | "hpView">, table: HpView, ownerRole: AnyRole): HpView =>
  ownerRole && !runsTable(ownerRole) ? "numbers" : t.hpView ?? (isMonster(t, ownerRole) ? table : "numbers");

/** How much is left of its first bar, 0 to 1; null when it has none. `bars`: the resources that are bars, in order. */
function left(t: Pick<Token, "res">, id: number): number | null {
  const r = t.res?.[id];
  return r && r.v !== null && r.m ? Math.min(1, Math.max(0, r.v / r.m)) : null;
}
export function conditionOf(t: Pick<Token, "res">, bars: number[]): Condition | undefined {
  const f = bars.map(id => left(t, id)).find(x => x !== null);
  return f === undefined || f === null ? undefined : CONDITIONS[f <= 0 ? 0 : f >= 1 ? 5 : 1 + Math.floor(f * 4)];
}

/** The token without the effects only who runs the table sees. */
const openToken = (t: Token): Token => (t.effects?.some(e => e.secret) ? { ...t, effects: t.effects.filter(e => !e.secret) } : t);

/** The token as players get it. */
export function playersToken(whole: Token, table: HpView, ownerRole: AnyRole, bars: number[]): Token {
  const t = openToken(whole);
  const view = hpViewOf(t, table, ownerRole), monster = isMonster(t, ownerRole);
  if (view === "numbers" && !monster) return t;
  const { hpView: _, initRoll: __, ...rest } = t;
  const token: Token = { ...rest, notes: monster ? "" : t.notes };
  if (view === "numbers") return token;
  token.res = {};
  delete token.sizeGave;                                  // it would tell of the resources they don't see
  delete token.sizeTook;
  token.blur = { as: view };
  if (view === "words") {
    const condition = conditionOf(t, bars);
    if (condition) token.blur.condition = condition;
  }
  // in tenths, and never empty while anything is left
  if (view === "bars") for (const id of bars) {
    const f = left(t, id);
    if (f !== null) token.res[id] = { v: Math.ceil(f * 10) * 10, m: 100 };
  }
  return token;
}
