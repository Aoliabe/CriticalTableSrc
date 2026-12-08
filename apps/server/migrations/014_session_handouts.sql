-- 014_session_handouts.sql
-- Handouts of a session (Game master panel -> Handouts): a picture, a video or a PDF, and / or a text.
--
-- asset: like the ones on maps, { assetId: SHA-256, name, mime, size, lib?, by }; the file itself isn't stored
-- shown_to: "all", or [ "u:<user id>", "g:<guest id>", ... ]; [] = nobody
-- Deleting a session deletes its handouts.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires the existing `sessions` table.

CREATE TABLE IF NOT EXISTS session_handouts (
  handout_id INT          NOT NULL AUTO_INCREMENT,
  session_id CHAR(36)     NOT NULL,
  title      VARCHAR(80)  NOT NULL DEFAULT '',
  body       TEXT         NOT NULL,
  asset      JSON         NULL,
  shown_to   JSON         NULL,
  created_at TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (handout_id),
  KEY idx_handouts_session (session_id),
  CONSTRAINT fk_handouts_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
