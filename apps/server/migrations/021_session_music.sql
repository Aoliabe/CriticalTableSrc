-- 021_session_music.sql
-- Music of a session (Game master panel -> Music): files that everyone at the table hears at the same moment.
--
-- session_tracks.asset: like the ones on maps, { assetId: SHA-256, name, mime, size, lib?, by }; the file itself isn't stored
-- session_music.state: what's playing, { track, playing, from (seconds), at (when that was, in ms), repeat, volume }
-- user_assets.file_type: music may be in people's libraries too
-- Deleting a session deletes its music.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires the existing `sessions` and `user_assets` tables.

CREATE TABLE IF NOT EXISTS session_tracks (
  track_id   INT         NOT NULL AUTO_INCREMENT,
  session_id CHAR(36)    NOT NULL,
  title      VARCHAR(80) NOT NULL,
  seconds    DOUBLE      NOT NULL,
  asset      JSON        NOT NULL,
  sort_order INT         NOT NULL DEFAULT 0,
  created_at TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (track_id),
  KEY idx_tracks_session (session_id, sort_order),
  CONSTRAINT fk_tracks_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS session_music (
  session_id CHAR(36) NOT NULL,
  state      JSON     NOT NULL,
  PRIMARY KEY (session_id),
  CONSTRAINT fk_music_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE user_assets
  MODIFY file_type ENUM('image','video','pdf','other','audio') NOT NULL;
