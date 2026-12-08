-- 042_map_shades.sql
-- Twilight and darkness painted on a map (2026-12-07). The master paints them in Scene -> Perception -> Fog of war, with the fog's
-- tools (pick the twilight or moon icon first). There a token sees with its sight for that light instead of the map's; darkness wins
-- over twilight; a light the master put still brightens it.
--   session_maps.shades   JSON, NULL when nothing is painted:
--                         { "twilight": <Fog> | null, "dark": <Fog> | null }
--                         <Fog> = { "cols", "rows", "cw", "ch", "x0", "y0", "runs" }, the same as session_maps.fog.
-- Sockets: fog:op carries "layer": "twilight" | "dark" for these; fog:state and fog:undo take "layer" too (none: the fog).
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none left.
-- Cleanup:
--   ALTER TABLE session_maps DROP COLUMN shades;

ALTER TABLE session_maps ADD COLUMN shades JSON NULL AFTER fog;
