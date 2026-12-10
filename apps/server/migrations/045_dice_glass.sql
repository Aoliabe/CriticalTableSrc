-- 045_dice_glass.sql
-- Glass dice skins (2026-12-10). Admin -> Dice skins -> "Glass": the table seen through the die's see-through parts
-- (where the picture is transparent or its opacity is low), bent (refraction, index 1.00–2.33), tinted more where the die is
-- thick, frosted (blurred), with color fringes and a glow. Stored as JSON, e.g.
--   {"refract":90,"ior":150,"tint":"#ffffff","thick":0,"glow":0,"glowColor":"#ffffff","frost":0,"fringe":0}
-- NULL: a plain skin. Throws carry it with the skin's look.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup:
--   ALTER TABLE dice_skins DROP COLUMN glass;

ALTER TABLE dice_skins ADD COLUMN glass VARCHAR(400) NULL AFTER opacity;
