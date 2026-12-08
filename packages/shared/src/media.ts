// Pictures and videos on the table. The bytes never go through the server: only this does.
import { clampNumber } from "./limits";

/** A file, known by its fingerprint. */
export type AssetMeta = {
  /** SHA-256 of the bytes, in hex */
  assetId: string;
  name: string;
  mime: string;
  size: number;
  /** the owner's library item (Google Drive / OneDrive / link) the table can fetch it from */
  lib?: number;
  /** who put it on the table ("u:<id>" / "g:<id>"): their browser re-saves a missing cloud copy */
  by?: string;
};

/** How a picture is framed: zoom, and offset in frame widths / heights. */
export type Crop = { scale: number; x: number; y: number };
export const DEFAULT_CROP: Crop = { scale: 1, x: 0, y: 0 };
export const MAX_CROP_SCALE = 4;
/** Enough to reach the far end of a very long picture at full zoom. */
export const MAX_CROP_OFFSET = 10;

/** A framing within limits, whatever came in: the same for tokens, portraits and profile pictures. */
export const cleanCrop = (c: { scale?: unknown; x?: unknown; y?: unknown }): Crop => ({
  scale: clampNumber(c.scale, 1, MAX_CROP_SCALE, DEFAULT_CROP.scale),
  x: clampNumber(c.x, -MAX_CROP_OFFSET, MAX_CROP_OFFSET, DEFAULT_CROP.x),
  y: clampNumber(c.y, -MAX_CROP_OFFSET, MAX_CROP_OFFSET, DEFAULT_CROP.y),
});

export type Background = { type: "image" | "video"; asset: AssetMeta };
