-- 055_session_logs.sql
-- The last 10 changes at each table (2026-12-27), for the master to undo or redo: moves, resources and effects by hand, applied rolls, deleted tokens.
-- done = 0: undone. message_id: the applied roll's message. entry_data: what each token had before and after (deleted ones whole).
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: DROP TABLE session_logs;

CREATE TABLE IF NOT EXISTS session_logs (
  log_id      BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id  CHAR(36)     NOT NULL,
  who         VARCHAR(120) NOT NULL,
  kind        VARCHAR(10)  NOT NULL,
  done        TINYINT(1)   NOT NULL DEFAULT 1,
  message_id  BIGINT       NULL,
  entry_data  JSON         NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_logs_session (session_id, log_id),
  CONSTRAINT fk_logs_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
