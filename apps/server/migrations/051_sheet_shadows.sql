-- 051_sheet_shadows.sql
-- A converted sheet kept beside the character (2026-12-25): what a table's converter made of a Roll20 export, saved when its owner
-- opens it at a table (or converts it in My characters), so the profile shows a sheet and not the file. What's typed in it stays in
-- character_sheet_values, the same for both. One per character and file: the last conversion wins; it goes with the file.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: DROP TABLE character_sheet_shadows;

CREATE TABLE IF NOT EXISTS character_sheet_shadows (
  character_id INT         NOT NULL,
  asset_id     INT         NOT NULL,
  made_by      VARCHAR(80) NOT NULL DEFAULT '',   -- the converter's name
  sheet        MEDIUMTEXT  NOT NULL,              -- a "criticaltable-sheet" (docs/character-sheet-json.md)
  updated_at   TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (character_id, asset_id),
  CONSTRAINT fk_sheetshadows_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
