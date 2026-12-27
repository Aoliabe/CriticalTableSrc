-- 056_bestiary_monsters.sql
-- Monsters of a bestiary (2026-12-27): a character's file may be a whole bestiary; `part` says which of its monsters the character
-- is, by name. NULL: the file is the sheet itself, as before. No file is made for each monster.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: ALTER TABLE character_files DROP COLUMN part;   (monsters placed from a bestiary would lose their sheets)

ALTER TABLE character_files ADD COLUMN part VARCHAR(80) NULL AFTER asset_id;
