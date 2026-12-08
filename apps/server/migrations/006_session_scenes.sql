-- 006_session_scenes.sql
-- What's on each table — the map, the grid and the tokens — so it survives server restarts.
-- One row per session, written ~1.5 s after a change (and on shutdown). The images and videos are
-- NOT stored here: each asset is { assetId: SHA-256, name, mime, size, lib? }, where `lib` points to
-- the owner's user_assets row (Google Drive / OneDrive / link) the table can fetch it from.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires the existing `sessions` table. Deleting a session deletes its scene.

CREATE TABLE IF NOT EXISTS session_scenes (
  session_id  CHAR(36)  NOT NULL,
  background  JSON      NULL,     -- { type: "image"|"video", asset: {...} }
  grid        JSON      NULL,     -- grid settings, including measuring (unit, per cell, diagonals)
  tokens      JSON      NULL,     -- [ { id, asset, name, size, x, y, res, crop, notes, owner }, ... ]
  updated_at  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id),
  CONSTRAINT fk_scenes_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
