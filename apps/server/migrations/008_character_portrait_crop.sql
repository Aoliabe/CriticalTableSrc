-- 008_character_portrait_crop.sql
-- How a character's picture is framed in its circle (zoom and position), the same way the profile
-- picture is framed (user_assets.token_scale / token_x / token_y). Set in the picture dialog
-- (profile → Characters, or the sheet window at a table) and used wherever the portrait shows,
-- and as the starting framing when a token is made from the character.
--   portrait_scale: 1 to 4 (zoom)      portrait_x / portrait_y: offset, in frame widths
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires 007 (user_characters). MySQL has no "ADD COLUMN IF NOT EXISTS": run once.

ALTER TABLE user_characters
  ADD COLUMN portrait_scale DOUBLE NOT NULL DEFAULT 1 AFTER portrait_asset,
  ADD COLUMN portrait_x     DOUBLE NOT NULL DEFAULT 0 AFTER portrait_scale,
  ADD COLUMN portrait_y     DOUBLE NOT NULL DEFAULT 0 AFTER portrait_x;
