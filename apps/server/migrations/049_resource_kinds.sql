-- 049_resource_kinds.sql
-- Resources for some kinds of token only (2026-12-25), like a troop's size for monsters. for_kinds: the kinds that have it,
-- separated by commas ("monster", "pc,npc"); NULL = all of them, as every resource was until now.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: ALTER TABLE session_resource_types DROP COLUMN for_kinds;

ALTER TABLE session_resource_types ADD COLUMN for_kinds VARCHAR(20) NULL AFTER to_sheet;
