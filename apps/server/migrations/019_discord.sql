-- 019_discord.sql
-- Logging in with Discord, and the Discord channel of a table.
--
-- users.discord_id: Discord's own number for that person; NULL: not connected
-- session_discord: where a table posts (a webhook, made by whoever connected it in Discord's own window).
--   webhook_token lets anyone who has it post there: it never leaves the backend.
--   settings: { "schedule": bool, "handouts": bool, "rolls": bool }
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

ALTER TABLE users
  ADD COLUMN discord_id VARCHAR(32) NULL UNIQUE AFTER google_id;

CREATE TABLE IF NOT EXISTS session_discord (
  session_id    CHAR(36)     NOT NULL,
  webhook_id    VARCHAR(32)  NOT NULL,
  webhook_token VARCHAR(128) NOT NULL,
  guild_id      VARCHAR(32)  NULL,
  channel_id    VARCHAR(32)  NOT NULL,
  settings      JSON         NOT NULL,
  connected_by  INT          NULL,
  created_at    TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id),
  CONSTRAINT fk_discord_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE,
  CONSTRAINT fk_discord_user FOREIGN KEY (connected_by) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
