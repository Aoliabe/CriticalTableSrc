-- 007_characters.sql
-- Characters live with their user (reusable across sessions and one-shots). Level 1: a name, a
-- picture and sheet files (PDF or images) — all from the user's own library (user_assets), so the
-- files stay in their Google Drive / OneDrive / links. Tokens on a table link to a character by id
-- (stored in session_scenes.tokens[].character).
--
-- Who can open a sheet at a table: its owner; the session's owner, admins and master; everyone at the
-- table only when public_sheet = 1 ("Everyone at the table can open the sheet").
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires `users` and `user_assets`. Deleting a user deletes their characters; deleting a library
-- item removes it from sheets (and clears it as a picture).

CREATE TABLE IF NOT EXISTS user_characters (
  character_id   INT          NOT NULL AUTO_INCREMENT,
  user_id        INT          NOT NULL,
  name           VARCHAR(60)  NOT NULL,
  portrait_asset INT          NULL,                  -- user_assets.asset_id (image/video)
  public_sheet   TINYINT(1)   NOT NULL DEFAULT 0,
  created_at     TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (character_id),
  KEY idx_characters_user (user_id),
  CONSTRAINT fk_characters_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_characters_portrait FOREIGN KEY (portrait_asset) REFERENCES user_assets (asset_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS character_files (
  character_id INT       NOT NULL,
  asset_id     INT       NOT NULL,                   -- user_assets.asset_id (pdf/image)
  added_at     TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (character_id, asset_id),
  CONSTRAINT fk_charfiles_character FOREIGN KEY (character_id) REFERENCES user_characters (character_id) ON DELETE CASCADE,
  CONSTRAINT fk_charfiles_asset FOREIGN KEY (asset_id) REFERENCES user_assets (asset_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
