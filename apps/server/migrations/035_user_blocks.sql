-- 035_user_blocks.sql
-- Blocking someone (profile → Social): they can't ask you for friendship, nor ask to join the tables you own;
-- blocking also ends a friendship or a waiting request between the two.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: INSERT INTO user_blocks (user_id, blocked_id) VALUES (<your user id>, <someone else's user id>);

CREATE TABLE IF NOT EXISTS user_blocks (
  user_id    INT       NOT NULL,
  blocked_id INT       NOT NULL,
  created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, blocked_id),
  KEY idx_blocks_blocked (blocked_id),
  CONSTRAINT fk_blocks_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_blocks_blocked FOREIGN KEY (blocked_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
