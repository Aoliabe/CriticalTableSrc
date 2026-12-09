-- 043_table_mode.sql
-- Light tables (2026-12-09). When creating a session the owner picks Light or Full. A light table has one map, tokens, chat,
-- dice, the Adventure panel and a Resources panel; no sheets on tokens, no target/heal/save/effect pop-ups, no notes, no walls,
-- fog, lights or scenes to set up. Profile -> Sessions -> Manage: "Full mode" (checked and locked on full tables); a light
-- table's owner may check it once: the table becomes full and never goes back (socket session:makeFull).
--   sessions.mode   'full' | 'light', every table before this is 'full'.
-- Sockets: session:create takes "mode"; session:mode { session_id, mode } is sent on room:join and to the table on the change.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data (dev, 2026-12-09): session "Light try" of PublicTester_b1 (user 4), made light from Profile -> Sessions and then
-- turned full from Manage -> "Full mode". Remove: DELETE FROM sessions WHERE name = 'Light try' AND user_id = 4;
-- Cleanup:
--   ALTER TABLE sessions DROP COLUMN mode;

ALTER TABLE sessions ADD COLUMN mode ENUM('full','light') NOT NULL DEFAULT 'full' AFTER public;
