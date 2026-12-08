-- 004_session_messages.sql
-- The table chat: text messages and /r dice rolls, kept per session.
-- Rolls are made on the server; `body` holds the expression (+ label) and `result` the full breakdown
-- (every die, which were kept/dropped, the total) as JSON, so the chat can redraw it later.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires the existing `sessions` table. Deleting a session deletes its messages.

CREATE TABLE IF NOT EXISTS session_messages (
  message_id  BIGINT       NOT NULL AUTO_INCREMENT,
  session_id  CHAR(36)     NOT NULL,
  author_key  VARCHAR(48)  NOT NULL,                 -- 'u:<user_id>' or 'g:<guest request id>'
  author_name VARCHAR(100) NOT NULL,                 -- display name at the time of writing
  kind        ENUM('text','roll') NOT NULL DEFAULT 'text',
  body        VARCHAR(1000) NOT NULL,
  result      JSON         NULL,                     -- roll breakdown; NULL for text
  created_at  TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (message_id),
  KEY idx_messages_session (session_id, message_id),
  CONSTRAINT fk_messages_session FOREIGN KEY (session_id)
    REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
