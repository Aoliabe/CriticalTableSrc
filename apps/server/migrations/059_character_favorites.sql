-- 059_character_favorites.sql
-- The order of someone's characters in the profile (2026-12-29):
--   user_characters.favorite: 1 = marked, 0 = unmarked though it's on the player card, NULL = not chosen (those on the card count).
--   user_characters.played_at: when its owner was last at a table where one of its tokens stands (written on entering and leaving).
--     Characters from before start with the last time their sheet was written in.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: ALTER TABLE user_characters DROP COLUMN favorite, DROP COLUMN played_at;

ALTER TABLE user_characters ADD COLUMN favorite TINYINT(1) NULL AFTER card_note;
ALTER TABLE user_characters ADD COLUMN played_at DATETIME NULL AFTER favorite;
UPDATE user_characters c SET c.played_at =
  (SELECT MAX(v.updated_at) FROM character_sheet_values v WHERE v.character_id = c.character_id);
