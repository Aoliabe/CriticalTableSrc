// What a fillable sheet is made of, and what can be rolled on it. Nothing here knows of PDFs.
import type { CellSpend, EffectCost, TurnCost } from "@criticaltable/shared";

/** Left, bottom, right, top; y grows upwards, as on paper. */
export type Rect = readonly [number, number, number, number];

export type SheetField = {
  name: string;
  page: number;
  rect: Rect;
  /** as it's seen on the page */
  text: string;
  /** the fields its formula uses */
  uses: string[];
  /** not a field: a place on a sheet that's only printed */
  printed?: true;
};
/** A field that can be written in, as the PDF has it. */
export type SheetInput = {
  /** of its widget, in the PDF */
  id: string;
  name: string;
  page: number;
  rect: Rect;
  type: "text" | "check" | "radio" | "choice";
  /** what the PDF says: text, a ticked box, the value of the radio button that's picked ("" for none), the option chosen */
  value: string | boolean;
  /** of a radio button: its value, when it's the one picked */
  on?: string;
  multiline?: boolean;
  maxLen?: number;
  /** one letter in each of maxLen boxes */
  comb?: boolean;
  options?: { value: string; label: string }[];
  readOnly?: boolean;
  align: "left" | "center" | "right";
  /** in points; 0: as much as fits */
  size: number;
  /** "#rrggbb" */
  color: string;
  /** Acrobat's plain sums and the like, worked out here: its own scripts never run */
  formula?: Formula;
  /** how many decimals its number shows */
  decimals?: number;
};
export type Formula = { op: "SUM" | "PRD" | "AVG" | "MIN" | "MAX"; of: string[] };

/** Something printed on the page. */
export type SheetWord = { page: number; text: string; x: number; y: number; w: number; h: number; font?: string };

/** Something to click: */
export type Rollable = {
  /** the sheet doesn't list it: the system's list says how it's rolled (`ActionList.missing`) */
  missing?: true;
  /** the field it's in */
  field: SheetField;
  label: string;
  /** other names the sheet calls it by ("FOR" for "Força", from what adds it elsewhere) */
  aka?: string[];
  /** initiative puts its token in the turn order; damage is an attack's, rolled apart from it */
  kind: "roll" | "initiative" | "attack" | "damage";
  /** what to roll ("1d20+7"); of an attack: to hit, empty when it isn't rolled */
  roll: string;
  /** of an attack: what it does */
  damage?: string;
  /** of an attack: what it takes from the sheet's number columns (ammo, charges) */
  spend?: CellSpend[];
  /** of damage: its attack's label; of an attack: the label its damage goes by, when it's another */
  of?: string;
  /** a critical from this number on, and what it multiplies */
  threat?: number;
  times?: number;
  /** of an attack: what it costs the one who rolls (a JSON sheet entry’s `cost`) */
  cost?: EffectCost[];
  /** of an attack: how the roll pop-up starts (a JSON sheet entry's) */
  setup?: AttackSetup;
};

/** An effect a sheet's attack puts on its targets: its name in System → Effects, and its turns (a number or dice; none: the effect's own);
 *  `crit`: only on those a critical hits. */
export type SheetEffect = { name: string; turns?: string; crit?: true };
/**
 * How a sheet's attack fills the roll pop-up, besides its dice: no roll to hit (`test: false`), no damage (`hurts: false`), the
 * damage's type or element (by its name in System → Damage), effects, and what it costs the turn. Names the table hasn't are left out there.
 */
/** `defense`: the table's defense it's compared to ("CA toque"); none: the first. */
export type AttackSetup = { test?: false; hurts?: false; type?: string; /** the damage's type on a critical, instead of its own */ critType?: string; /** its critical's damage: "4d6+5" in place of the table's rule, "+1d10" added to it once */ critDamage?: string; /** its tags (System → Damage: "silver"), for its targets' rules */ tags?: string[]; /** how much of their flat reduction it ignores (999: all) */ pierce?: number; /** the resource it takes or gives back; only a step's */ resource?: string; defense?: string; effects?: SheetEffect[]; /** effects it ends on its targets, by name or tag */ remove?: string[]; turn?: TurnCost };

/** A game, as far as a sheet needs it. */
export type GameSystem = {
  id: string;
  /** what's rolled with a d20 and its total, as it's called; other spellings behind it */
  skills: readonly (readonly [string, ...string[]])[];
  /** their names, and how fields are called */
  attributes: readonly (readonly [string, RegExp])[];
};
