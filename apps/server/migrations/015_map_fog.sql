-- 015_map_fog.sql
-- The fog of war on each map.
--
-- session_maps.fog: { cols, rows, cw, ch, x0, y0, runs }: how the mask's cells lie on the map (in its pixels), and how many cells
--   in a row are alike, starting with the uncovered ones (base 36, row after row). NULL: no fog
-- session_maps.tokens (unchanged column): a monster under the fog also holds  fogged: true
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires 013 (session_maps). MySQL has no "ADD COLUMN IF NOT EXISTS": run once.

ALTER TABLE session_maps
  ADD COLUMN fog JSON NULL AFTER fight;
