// Characters live with their user and go to any table.
import type { Crop } from "./media";

/** `part`: which monster of the file it is, when that's a bestiary (bestiary.ts); its sheet is that monster's, and so is the title. */
export type CharacterFile = { id: number; title: string; type: string; part?: string; partId?: string;
  /** a sheet of the character's own, kept here: removed, it's gone */
  copy?: true };

/** The game a character is of: a system file of its owner's library, or a table they're at. Its sheet uses that game's rules in the profile. */
export type CharacterSystem = { asset: number; title: string } | { session: string; title: string };

/** A character as its owner sees it. */
export type Character = {
  id: number;
  name: string;
  /** library item */
  portrait: number | null;
  portraitCrop: Crop;
  publicSheet: boolean;
  /** made for a monster's token (or its copies): not among their characters, and gone with its last token */
  forToken: boolean;
  /** first in their list: marked so, or on their player card */
  favorite: boolean;
  /** when they were last at a table where it stands; null: never, as far as known */
  played: string | null;
  system: CharacterSystem | null;
  files: CharacterFile[];
  /** the tables where a token stands for it */
  sessions: { id: string; name: string }[];
};

/** A character whose sheet is opened at a table. */
export type SheetCharacter = Character & { mine: boolean; manager: boolean; /** their token stands for it */ controls: boolean; tableShared: boolean | null;
  /** the table controls sheet changes: players don't write in it there, and it shows the file and version its masters picked */
  controlled?: boolean };

/** A version of what's typed in one PDF of a character (tables that control sheet changes keep them). */
export type SheetVersion = { id: number; asset: number; draft: boolean; created: string; updated: string };
/** A character on a table, as its owner, admins and master audit it from the profile. */
export type AuditedCharacter = Character & { owner: number };
/** The characters on a table, for those who run it. */
export type TableCharacters = { control: boolean; /** owner or admin: may switch control */ manages: boolean; characters: AuditedCharacter[] };
/** One character's sheets, versions, and what the table uses. */
export type CharacterAudit = { character: AuditedCharacter; versions: SheetVersion[]; choice: { asset: number; version: number | null } | null };
