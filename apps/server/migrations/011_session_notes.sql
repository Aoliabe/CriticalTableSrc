-- 011_session_notes.sql
-- Notes of a session, written at the table or from the profile. Each has one author; until it's shared, only they read it.
--
-- author_key: "u:<user id>" or "g:<guest id>"      author_name: their name when they began it
-- shared: 1 = everyone in the session reads it
-- Deleting a session deletes its notes.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires the existing `sessions` table.

CREATE TABLE IF NOT EXISTS session_notes (
  note_id     INT          NOT NULL AUTO_INCREMENT,
  session_id  CHAR(36)     NOT NULL,
  author_key  VARCHAR(48)  NOT NULL,
  author_name VARCHAR(100) NOT NULL,
  title       VARCHAR(80)  NOT NULL DEFAULT '',
  body        TEXT         NOT NULL,
  shared      TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (note_id),
  KEY idx_notes_session (session_id, author_key),
  CONSTRAINT fk_notes_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
