-- 047_json_kind.sql
-- The sheet workshop (2026-12-12): what a JSON file in a library is made as. "sheet": saved by the sheet workshop
-- (/sheet-workshop.html), or marked so by it (POST /api/media/json-kind); a clone keeps it. NULL: not said (older files,
-- systems, effects books, converters). The workshop's Shelf lists the public ones: GET /api/media/public?kind=sheet.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup:
--   ALTER TABLE user_assets DROP COLUMN json_kind;

ALTER TABLE user_assets ADD COLUMN json_kind VARCHAR(16) NULL AFTER file_type;
