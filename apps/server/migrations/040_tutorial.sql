-- 040_tutorial.sql
-- The tutorial (2026-12-06). An admin picks one table as the tutorial's template (Admin -> Tutorial). Whoever starts the
-- tutorial gets a copy of it of their own: its maps, tokens, walls, grid, system, resources, handouts and music tracks, owned
-- by a built-in account ("Mestre Tutorial", no email, no password: nobody can sign in as it), with them as a player.
--   site_settings          one value per name, kept for the whole site; 'tutorial_table' = the template's session_id,
--                          'tutorial_master' = the built-in account's user_id.
--   sessions.tutorial_of   the template a copy was made from (NULL: an ordinary table).
--   sessions.tutorial_for  whose copy it is; deleting the account deletes it. Copies unused for 7 days are deleted.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts), and makes the built-in account there.
-- Test data: Admin -> Tutorial, pick a table you own, "Try it as a player".
-- Cleanup:
--   DELETE FROM sessions WHERE tutorial_for IS NOT NULL;
--   ALTER TABLE sessions DROP FOREIGN KEY fk_sessions_tutorial_of; ALTER TABLE sessions DROP FOREIGN KEY fk_sessions_tutorial_for;
--   ALTER TABLE sessions DROP COLUMN tutorial_of, DROP COLUMN tutorial_for;
--   DELETE FROM users WHERE user_id = (SELECT value FROM site_settings WHERE name = 'tutorial_master');
--   DROP TABLE site_settings;

CREATE TABLE IF NOT EXISTS site_settings (
  name       VARCHAR(40)  NOT NULL,
  value      VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE sessions
  ADD COLUMN tutorial_of  CHAR(36) NULL,
  ADD COLUMN tutorial_for INT      NULL,
  ADD KEY idx_sessions_tutorial_for (tutorial_for),
  ADD CONSTRAINT fk_sessions_tutorial_of FOREIGN KEY (tutorial_of) REFERENCES sessions (session_id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_sessions_tutorial_for FOREIGN KEY (tutorial_for) REFERENCES users (user_id) ON DELETE CASCADE;

-- the built-in account (the server does this on startup when site_settings has no 'tutorial_master')
INSERT INTO users (display_name, terms_accepted) VALUES ('Mestre Tutorial', 1);
INSERT INTO site_settings (name, value) VALUES ('tutorial_master', LAST_INSERT_ID());
