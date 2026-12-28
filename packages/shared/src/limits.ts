// How much and how long: the backend refuses or cuts what's beyond these, the pages stop people before that.

export const LIMITS = {
  /** a map or token file shared at the table */
  assetBytes: 200 * 1024 * 1024,
  /** a token that moves (a video or a GIF): every one plays at once on everyone's table */
  movingTokenBytes: 20 * 1024 * 1024,
  assetName: 120,
  tokens: 300,
  tokenName: 40,
  tokenNotes: 500,
  /** in grid cells */
  tokenSize: 6,
  resources: 50,
  resourceName: 20,
  characters: 300,
  /** tables of one account */
  tables: 100,
  /** what all the sheets of an account take here: what's typed in them, versions, converted and copied sheets (bytes) */
  accountSheets: 25 * 1024 * 1024,
  /** one sheet copied into a character (bytes) */
  copiedSheet: 300_000,
  /** made for a monster's token or its copies: they go with it, and aren't among those */
  tokenCharacters: 2000,
  characterName: 60,
  characterFiles: 10,
  guestName: 30,
  chatText: 1000,
  /** on one token */
  effects: 100,
  effectName: 40,
  /** what a master calls a table's rules (System tab), kept in its file */
  systemName: 60,
  effectTurns: 99,
  initiative: 9999,
  initiativeRoll: 40,
  /** of one session */
  maps: 50,
  mapName: 60,
  /** in one scene */
  pictures: 30,
  walls: 1500,
  exits: 20,
  /** of a map's picture, in table pixels */
  pictureSide: 20_000,
  /** of one person in one session */
  notes: 200,
  noteTitle: 80,
  noteText: 10_000,
  /** of one session */
  handouts: 200,
  handoutTitle: 80,
  handoutText: 10_000,
  /** of one session */
  tracks: 200,
  trackTitle: 80,
  trackSeconds: 6 * 60 * 60,
  musicBytes: 60 * 1024 * 1024,
  /** on one map */
  drawings: 200,
  drawingPoints: 400,
} as const;

/** A file's fingerprint: SHA-256 in hex. */
export const ASSET_ID = /^[a-f0-9]{64}$/;

/** A number within [min, max], or `fallback` when it isn't a number. */
export function clampNumber<T>(value: unknown, min: number, max: number, fallback: T): number | T {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
