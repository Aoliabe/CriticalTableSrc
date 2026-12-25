-- 050_scene_exits.sql
-- A scene's exits (2026-12-25): areas that lead to other scenes. JSON [{id, x, y, w, h, to}], `to` a map_id of the same table
-- or null (not chosen yet); NULL = none. session_maps.entrance keeps its column but holds an area now, {x, y, w, h}; a point
-- saved before ({x, y}) is read as a small area around it.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: ALTER TABLE session_maps DROP COLUMN exits;

ALTER TABLE session_maps ADD COLUMN exits JSON NULL AFTER entrance;
