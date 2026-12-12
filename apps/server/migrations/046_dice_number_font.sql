-- 046_dice_number_font.sql
-- Dice skin numbers (2026-12-11). Admin -> Dice skins: the font of the numbers, a file of apps/web/assets/Dice/fonts
-- (.woff2/.woff/.ttf/.otf, bundled at build; NULL: the default font), and their opacity (10-100).
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup:
--   ALTER TABLE dice_skins DROP COLUMN ink_opacity, DROP COLUMN font;

ALTER TABLE dice_skins ADD COLUMN font VARCHAR(120) NULL AFTER opacity;
ALTER TABLE dice_skins ADD COLUMN ink_opacity TINYINT NOT NULL DEFAULT 100 AFTER font;
