// tableCard.ts — a table's public card, and the Session Finder that lists them (profile → Social → Session Finder).
import type { Crop } from "./media";

export const TABLE_CARD = {
  about: 300,
  system: 40,
  /** how many players, and spectators, a table takes */
  spots: 99,
};

/** Looking for a table to play at, or to watch. */
export const FINDER_MODES = ["play", "spectate"] as const;
export type FinderMode = (typeof FINDER_MODES)[number];

/** What its owner and admins edit. `hours`: when it plays, the week in UTC (see WEEK_HOURS). */
export type TableCardFields = {
  system: string; languages: string[]; hours: string; about: string; playerSpots: number; spectatorSpots: number;
};

/** A table as the finder shows it. */
export type TableCard = TableCardFields & {
  id: string; name: string;
  /** how many players and spectators it has now */
  players: number; spectators: number;
  owner: { id: number; name: string; picture: { type: string; crop: Crop } | null };
};
