-- 052_session_macros.sql
-- Macros (2026-12-25): chat lines behind a button, each person's own at each table. owner_key is the person's key, as in
-- session_notes.author_key (a guest has theirs too). `macro_lines`: JSON array of 1 to 10 lines; color NULL = the page's own.
-- `shared` is for a later step (the master's, offered to everyone): always 0 now.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: DROP TABLE session_macros;

CREATE TABLE IF NOT EXISTS session_macros (
  macro_id    INT         NOT NULL AUTO_INCREMENT,
  session_id  CHAR(36)    NOT NULL,
  owner_key   VARCHAR(48) NOT NULL,
  name        VARCHAR(40) NOT NULL,
  icon        VARCHAR(16) NOT NULL DEFAULT '',
  color       CHAR(7)     NULL,
  macro_lines JSON        NOT NULL,
  sort_order  INT         NOT NULL DEFAULT 0,
  shared      TINYINT(1)  NOT NULL DEFAULT 0,
  created_at  TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (macro_id),
  KEY idx_macros_owner (session_id, owner_key),
  CONSTRAINT fk_macros_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
