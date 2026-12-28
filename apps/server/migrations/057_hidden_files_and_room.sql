-- 057_hidden_files_and_room.sql
-- File safety and limits (2026-12-27):
--   user_assets.hidden_at: a file removed from its owner's library while a character or a table uses it. It's only hidden: sheets,
--     what's typed in them and tables keep it. Adding the same file again brings it back (NULL).
--   character_files.part_id: the monster's permanent id in its bestiary, so renaming it there doesn't break tokens (NULL: by name, `part`).
--   bytes: how much each kept sheet text takes, for the account's limit (25 MB) and the admin page. MySQL fills it in.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: DELETE FROM user_assets WHERE hidden_at IS NOT NULL;   (takes those sheets off the characters)
--          ALTER TABLE user_assets DROP COLUMN hidden_at; ALTER TABLE character_files DROP COLUMN part_id;
--          ALTER TABLE character_sheet_values DROP COLUMN bytes; ALTER TABLE character_sheet_versions DROP COLUMN bytes;
--          ALTER TABLE character_sheet_shadows DROP COLUMN bytes;

ALTER TABLE user_assets ADD COLUMN hidden_at DATETIME NULL;
ALTER TABLE character_files ADD COLUMN part_id VARCHAR(40) NULL AFTER part;
ALTER TABLE character_sheet_values ADD COLUMN bytes INT UNSIGNED GENERATED ALWAYS AS (LENGTH(field_values)) STORED;
ALTER TABLE character_sheet_versions ADD COLUMN bytes INT UNSIGNED GENERATED ALWAYS AS (LENGTH(field_values)) STORED;
ALTER TABLE character_sheet_shadows ADD COLUMN bytes INT UNSIGNED GENERATED ALWAYS AS (LENGTH(sheet)) STORED;
