-- 034_pinned_resources.sql
-- Up to 50 resources per table: the pinned ones always show in a token's card head (pinIcon, System -> Resources),
-- the rest are picked from a drop-down there. Existing tables had at most 8, all shown, so all of them start pinned;
-- a new table's "HP" starts pinned.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: UPDATE session_resource_types SET pinned = 0 WHERE session_id = '<a session id>' AND name = 'Mana';

ALTER TABLE session_resource_types
  ADD COLUMN pinned TINYINT(1) NOT NULL DEFAULT 0 AFTER targetable;

UPDATE session_resource_types SET pinned = 1;
