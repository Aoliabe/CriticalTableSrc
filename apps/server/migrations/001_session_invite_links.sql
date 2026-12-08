-- 001_session_invite_links.sql
-- Shareable invite links for sessions (Session → Invite → "Invite link").
-- Anyone with a valid link joins the session with the link's role, without approval.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts),
-- so you only need to run it by hand if the database user can't create tables.
-- Requires the existing `sessions` table.

CREATE TABLE IF NOT EXISTS session_invite_links (
  token       VARCHAR(64) NOT NULL,                 -- random, url-safe (24 chars today)
  session_id  CHAR(36)    NOT NULL,
  role        ENUM('master','player','spectator') NOT NULL DEFAULT 'player',
  created_by  INT         NULL,                     -- users.user_id of the owner/admin who made it
  created_at  TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  DATETIME    NULL,                     -- NULL = until turned off
  revoked     TINYINT(1)  NOT NULL DEFAULT 0,       -- 1 = turned off
  uses        INT         NOT NULL DEFAULT 0,       -- how many people joined with it
  PRIMARY KEY (token),
  KEY idx_invite_links_session (session_id),
  CONSTRAINT fk_invite_links_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
