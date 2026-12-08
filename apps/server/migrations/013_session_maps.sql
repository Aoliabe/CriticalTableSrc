-- 013_session_maps.sql
-- Several maps per session. Each has its own picture, grid, tokens and turn order (the same JSON as session_scenes had).
--
-- session_scenes.active_map: the map the players are at (NULL: the first one)
-- session_scenes.background, grid, tokens, fight: not used any more; copied into each session's first map and left as they were
-- Deleting a session deletes its maps.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts); the copy only for sessions without maps.
-- Requires 006, 009 and 012 (session_scenes). MySQL has no "ADD COLUMN IF NOT EXISTS": run once.

CREATE TABLE IF NOT EXISTS session_maps (
  map_id     CHAR(36)    NOT NULL,
  session_id CHAR(36)    NOT NULL,
  name       VARCHAR(60) NOT NULL,
  sort_order INT         NOT NULL DEFAULT 0,
  background JSON        NULL,
  grid       JSON        NULL,
  tokens     JSON        NULL,
  fight      JSON        NULL,
  created_at TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (map_id),
  KEY idx_maps_session (session_id, sort_order),
  CONSTRAINT fk_maps_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE session_scenes
  ADD COLUMN active_map CHAR(36) NULL AFTER settings;

INSERT INTO session_maps (map_id, session_id, name, background, grid, tokens, fight)
  SELECT UUID(), ss.session_id, 'Map 1', ss.background, ss.grid, ss.tokens, ss.fight
    FROM session_scenes ss
   WHERE NOT EXISTS (SELECT 1 FROM session_maps m WHERE m.session_id = ss.session_id);
