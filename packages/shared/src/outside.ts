// A roll that comes from another program on the same page (Beyond20, someone's own sheet): docs/outside-rolls.md.

/** `hit`: a d20 against a target, which may be a critical; `damage`: more of it after one; `critical`: extra dice rolled only after one (the
 *  damage is then left as it is). */
export type OutsideKind = "hit" | "damage" | "critical";
export type OutsideRow = {
  /** "Slashing" */
  label?: string;
  /** "1d8+4": rolled by the table */
  dice?: string;
  /** already rolled elsewhere: the chat shows the number, saying so, and rolls nothing */
  total?: number;
  kind?: OutsideKind;
  /** a hit's critical from this number on (20) */
  threat?: number;
  /** a hit already rolled elsewhere that needs no comparing: a natural 20, or a natural 1 */
  outcome?: "critical" | "miss";
};
export type OutsideRoll = {
  /** the program's name: "Beyond20" */
  from?: string;
  /** who rolls, and what: "Aenan", "Longsword" */
  name?: string; title?: string;
  /** said before the rolls: "Save DC 15" */
  note?: string;
  /** only for those who run the table, who alone may ask for it */
  secret?: boolean;
  /** with targets marked, its `damage` rows heal them */
  heal?: boolean;
  /** with targets marked, the save they roll against its damage */
  save?: { name: string; dc: number };
  rolls?: OutsideRow[];
};
export const OUTSIDE_ROLLS = 12;
