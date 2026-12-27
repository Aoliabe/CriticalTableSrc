// log.ts — the last changes at a table, for those who run it to undo or redo (Adventure -> Tools).

/** How many a table keeps; the oldest goes. */
export const LOG_SIZE = 10;

/** move: tokens moved; change: resources and effects, by hand; roll: a roll put on its targets; gone: tokens deleted. */
export type LogKind = "move" | "change" | "roll" | "gone";

export type LogEntry = {
  id: number;
  /** ISO date */
  at: string;
  /** who did it, by name */
  who: string;
  kind: LogKind;
  /** false: undone, it can be done again */
  done: boolean;
  /** the tokens it changed */
  names: string[];
  /** what of them ("HP 10 → 7", "+ Bless"), or the roll's name */
  what?: string;
};
