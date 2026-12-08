-- 002_session_resource_types.sql
-- The resources tokens can track in a session (HP, Mana, Ammo…).
-- Owner, admin and master edit the list in Session → Tokens; players fill in the values on tokens.
-- A session gets one default row ('HP', red) the first time anyone opens it.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires the existing `sessions` table.

CREATE TABLE IF NOT EXISTS session_resource_types (
  resource_id INT         NOT NULL AUTO_INCREMENT,
  session_id  CHAR(36)    NOT NULL,
  name        VARCHAR(20) NOT NULL,                 -- e.g. 'HP', 'Mana'
  color       CHAR(7)     NOT NULL DEFAULT '#e53935', -- bar color, '#rrggbb'
  sort_order  INT         NOT NULL DEFAULT 0,       -- order of the bars under a token
  PRIMARY KEY (resource_id),
  KEY idx_resource_types_session (session_id),
  CONSTRAINT fk_resource_types_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
