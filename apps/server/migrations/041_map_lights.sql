-- 041_map_lights.sql
-- Lights on a map (2026-12-07). The master puts them in Scene -> Perception -> Lights: each one is brighter than the map within its
-- range, so a token sees a cell there with its sight for that light (normal or twilight) instead of the map's; walls stop them.
--   session_maps.lights   JSON list, NULL when there are none:
--                         [{ "id": "<1-40 letters, digits, _ or ->", "x": <table px>, "y": <table px>, "range": <grid unit, 0-1000>, "level": "normal" | "twilight" }]
--                         at most 100; a "dark" light or a bad entry is dropped when read.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none left (a light was placed on "Turns test" and removed again).
-- Cleanup:
--   ALTER TABLE session_maps DROP COLUMN lights;

ALTER TABLE session_maps ADD COLUMN lights JSON NULL AFTER light;
