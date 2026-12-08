// playerCard.ts — the public player card: what others see of you (profile → Account → Public card).
import type { Crop } from "./media";

export const CARD = {
  bio: 300,
  /** systems you play, each a name you type */
  systems: 8,
  systemName: 40,
  /** characters shown on the card, each with a line about them */
  characters: 6,
  characterNote: 140,
};

/** Languages someone can play in (shown in each reader's language by the browser). */
export const CARD_LANGUAGES = ["pt", "en", "es", "fr", "it", "de", "ja"] as const;
export const I_AM = ["player", "master", "both"] as const;
export type IAm = (typeof I_AM)[number];
/** Who sees the card besides you: everyone, friends, guild mates, people at a table with you. */
export const CARD_AUDIENCES = ["public", "friends", "guild", "played"] as const;
export type CardAudience = (typeof CARD_AUDIENCES)[number];

/** A week of hours in UTC, Sunday 00:00 first: "1" = free to play. */
export const WEEK_HOURS = 168;

export type CardCharacter = { id: number; name: string; note: string; portrait: { type: string; crop: Crop } | null };

/** The fields you edit. */
export type CardFields = {
  bio: string; iAm: IAm | null; languages: string[]; systems: string[]; hours: string; looking: boolean; seenBy: CardAudience[];
};

/** A card as someone sees it. */
export type PlayerCard = Omit<CardFields, "seenBy"> & {
  id: number; name: string; since: string;
  picture: { type: string; crop: Crop } | null;
  characters: CardCharacter[];
};
