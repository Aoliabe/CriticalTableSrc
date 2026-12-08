-- 029_scenes.sql
-- Scenes with maps inside: each row of session_maps is now a scene, which holds several maps (pictures) laid out on it,
-- its walls, and where players' tokens come in.
--
-- session_maps.pictures: JSON list of {id, name, type ('image'|'video'), asset, x, y, w, h, turn (0|90|180|270), flipX, flipY,
--                        hidden}, in the order they lie on each other (the last on top). NULL: from before scenes; the
--                        scene's background, if any, becomes its one picture at 0, 0, as big as its file (w = h = 0).
--                        `background` keeps the first picture, as the scene's thumbnail.
-- session_maps.walls:    JSON list of {id, a: {x, y}, b: {x, y}} in table pixels; tokens don't move or see through them.
-- session_maps.entrance: JSON {x, y} or NULL: where players' tokens that come to the scene are put.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: UPDATE session_maps SET walls = '[{"id":"w1","a":{"x":0,"y":300},"b":{"x":600,"y":300}}]', entrance = '{"x":100,"y":100}' WHERE map_id = '<a map id>';

ALTER TABLE session_maps
  ADD COLUMN pictures JSON NULL AFTER background,
  ADD COLUMN walls    JSON NULL AFTER pictures,
  ADD COLUMN entrance JSON NULL AFTER walls;
