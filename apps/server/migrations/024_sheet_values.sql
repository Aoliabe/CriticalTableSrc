-- 024_sheet_values.sql
-- What people typed in the fields of a character's fillable PDF sheet. The PDFs aren't on the server, so their fields' values are
-- kept here and shown over what the file itself says: one blank PDF can serve many characters.
--
-- field_values: { "<field name>": "text" | true | false }; a field that isn't there shows what the PDF says
-- Removing the file from the character removes what was typed in it.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

CREATE TABLE IF NOT EXISTS character_sheet_values (
  character_id INT       NOT NULL,
  asset_id     INT       NOT NULL,
  field_values JSON      NOT NULL,
  updated_at   TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (character_id, asset_id),
  CONSTRAINT fk_sheetvalues_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
