-- 048_token_characters.sql
-- Monsters' characters clean up after themselves (2026-12-25). for_token = 1: made while placing a monster (or several copies),
-- so its token has a sheet of its own. Not shown in My characters nor on the player card, not counted in the 300, and deleted
-- with the last token that stands for it (on any map of any table). Back to 0 (an ordinary character) when it's unlinked from
-- a token, or its token becomes a player's character. Characters made before this stay 0: nothing tells which were monsters'.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup:
--   DELETE FROM user_characters WHERE for_token = 1;   -- also takes the sheets of monsters still on tables
--   ALTER TABLE user_characters DROP COLUMN for_token;

ALTER TABLE user_characters ADD COLUMN for_token TINYINT(1) NOT NULL DEFAULT 0 AFTER public_sheet;
