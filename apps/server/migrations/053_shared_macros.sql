-- 053_shared_macros.sql
-- Shared macros (2026-12-26): a macro with `shared` = 1 is the table's, not its owner_key's: everyone who plays there uses it, only
-- those who run the table change it. `for_kinds`: the kinds of token it's offered to ("pc,npc"); NULL = every kind.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: DELETE FROM session_macros WHERE shared = 1; ALTER TABLE session_macros DROP COLUMN for_kinds;

ALTER TABLE session_macros ADD COLUMN for_kinds VARCHAR(20) NULL AFTER shared;
