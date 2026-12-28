-- 058_character_system.sql
-- Character creation in the profile (2026-12-27):
--   user_characters.system_asset / system_session: the game a character is of: a system file of its owner's library, or a table
--     they're at. Its sheet is filled in with that game's rules in the profile. One of them, or none (NULL).
--   asset_sheets: a sheet copied into a character. The copy is a hidden file of its owner's library (user_assets, provider 'copy',
--     link = a random id) and its text is here, up to 300 KB; it counts in the account's 25 MB. It goes with its character.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: DELETE FROM user_assets WHERE provider = 'copy';   (takes those sheets off the characters)
--          DROP TABLE asset_sheets;
--          ALTER TABLE user_characters DROP FOREIGN KEY fk_characters_system, DROP FOREIGN KEY fk_characters_game,
--            DROP COLUMN system_asset, DROP COLUMN system_session;

ALTER TABLE user_characters ADD COLUMN system_asset INT NULL;
ALTER TABLE user_characters ADD COLUMN system_session CHAR(36) NULL;
ALTER TABLE user_characters
  ADD CONSTRAINT fk_characters_system FOREIGN KEY (system_asset) REFERENCES user_assets (asset_id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_characters_game FOREIGN KEY (system_session) REFERENCES sessions (session_id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS asset_sheets (
  asset_id INT          NOT NULL,
  sheet    MEDIUMTEXT   NOT NULL,
  bytes    INT UNSIGNED GENERATED ALWAYS AS (LENGTH(sheet)) STORED,
  PRIMARY KEY (asset_id),
  CONSTRAINT fk_asset_sheets FOREIGN KEY (asset_id) REFERENCES user_assets (asset_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
