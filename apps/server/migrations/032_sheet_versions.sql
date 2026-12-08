-- 032_sheet_versions.sql
-- Tables that control character sheet changes (2026-12-02). The session's owner or an admin switches "Control character sheet
-- changes" on in the profile's Manage session dialog. While a character stands on such a table, what its owner writes in a PDF
-- sheet no longer changes what the table sees: it's kept as a new version, and the table's owner, admins and master audit the
-- character and pick the file and version the table uses. The owner can't write over the PDF in their cloud ("Replace") nor
-- remove the file a table picked; players can't write in the sheet at that table (its masters can, in the version it uses).
--
-- character_sheet_versions: frozen copies of what was typed in one PDF of a character. `draft` = 1 is the newest one, still
--   changing while its owner writes; picking a version for a table seals it (draft = 0), and the next change starts a new one.
-- session_sheet_choices: per table and character, the file (and the version of what's typed in it) the table uses. version_id
--   NULL = the file with what's typed in it now.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none needed; switch it on in a table, write in a character's sheet from the profile, and open Personagens.
-- Cleanup: DROP TABLE session_sheet_choices; DROP TABLE character_sheet_versions; ALTER TABLE sessions DROP COLUMN control_sheets;

ALTER TABLE sessions ADD COLUMN control_sheets TINYINT(1) NOT NULL DEFAULT 0 AFTER active_scene_id;

CREATE TABLE IF NOT EXISTS character_sheet_versions (
  version_id   INT       NOT NULL AUTO_INCREMENT,
  character_id INT       NOT NULL,
  asset_id     INT       NOT NULL,
  field_values JSON      NOT NULL,
  draft        TINYINT(1) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (version_id),
  KEY idx_versions_file (character_id, asset_id),
  CONSTRAINT fk_versions_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS session_sheet_choices (
  session_id   CHAR(36)  NOT NULL,
  character_id INT       NOT NULL,
  asset_id     INT       NOT NULL,
  version_id   INT       NULL,
  chosen_by    INT       NULL,
  chosen_at    TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id, character_id),
  CONSTRAINT fk_choices_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE,
  CONSTRAINT fk_choices_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE,
  CONSTRAINT fk_choices_version FOREIGN KEY (version_id) REFERENCES character_sheet_versions (version_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
