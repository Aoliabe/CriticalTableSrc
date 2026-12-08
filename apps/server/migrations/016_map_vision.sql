-- 016_map_vision.sql
-- How far characters see, and how much light there is on each map.
--
-- session_maps.light: 'normal', 'twilight' or 'dark'
-- session_maps.tokens (unchanged column): a character may also hold
--   vision: { normal, twilight, dark }: how far it sees in each light, in the grid's unit (feet or meters); null: without limit
-- session_scenes.settings (unchanged column) may also hold
--   sharedSight: true: each player sees what the whole party sees; otherwise only what their own characters see
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires 015 (session_maps.fog). MySQL has no "ADD COLUMN IF NOT EXISTS": run once.

ALTER TABLE session_maps
  ADD COLUMN light VARCHAR(10) NOT NULL DEFAULT 'normal' AFTER fog;
