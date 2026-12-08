-- 037_public_tables.sql
-- Public tables and the Session Finder (profile → Social → Session Finder).
-- sessions.public: 0 = private (the default), 1 = listed in the finder. Set in the table's Manage window.
-- session_cards: what the finder shows of a table, edited by its owner and admins: the system, languages, when it plays,
-- a few words about it, and how many spots are open for new players and for spectators. A table with no player spots
-- isn't found by those looking to play; one with no spectator spots, by those looking to watch.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data:
--   UPDATE sessions SET public = 1 WHERE session_id = '<one of your tables>';
--   INSERT INTO session_cards (session_id, system_name, languages, hours, about, player_spots, spectator_spots)
--     VALUES ('<one of your tables>', 'D&D 5e', 'pt,en', CONCAT(REPEAT('0', 140), REPEAT('1', 4), REPEAT('0', 24)),
--             'Weekly one-shots for beginners.', 2, 3);
--   -- the hours above: Friday 20:00–24:00 UTC

ALTER TABLE sessions ADD COLUMN public TINYINT(1) NOT NULL DEFAULT 0 AFTER control_sheets;

CREATE TABLE IF NOT EXISTS session_cards (
  session_id      CHAR(36)     NOT NULL,
  system_name     VARCHAR(40)  NOT NULL DEFAULT '',
  languages       VARCHAR(60)  NOT NULL DEFAULT '',   -- language codes, comma-separated
  hours           VARCHAR(168) NOT NULL DEFAULT '',   -- 168 x "0"/"1": when it plays, the week in UTC, Sunday 00:00 first
  about           VARCHAR(300) NOT NULL DEFAULT '',
  player_spots    TINYINT      NOT NULL DEFAULT 0,
  spectator_spots TINYINT      NOT NULL DEFAULT 0,
  updated_at      TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id),
  CONSTRAINT fk_session_cards_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
