-- 039_sheet_resources.sql
-- Whether what effects, damage, heals and costs do to a resource goes into the character's sheet too (System -> Resources,
-- changeTokenAndSheetIcon). On for bars (HP, mana: the sheet follows the token), off for single values (a defense an effect
-- lowers only on the token). What an effect gives while it lasts never goes into the sheet.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: UPDATE session_resource_types SET to_sheet = 0 WHERE session_id = '<a session id>' AND name = 'HP';

ALTER TABLE session_resource_types
  ADD COLUMN to_sheet TINYINT(1) NOT NULL DEFAULT 0 AFTER pinned;

UPDATE session_resource_types SET to_sheet = 1 WHERE kind = 'bar';
