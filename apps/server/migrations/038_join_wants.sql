-- 038_join_wants.sql
-- Asking to join from the Session Finder says what for: to play or to watch.
-- session_join_requests.wants: 'player' or 'spectator' (NULL: an older request, or one from a plain link to the table).
-- The table's Manage window lists the requests with "Accept player" / "Accept spectator" and "Reject …".
--
-- session_cards.player_spots / spectator_spots now hold how many players and spectators the table takes in all
-- (they held the open spots before). The finder shows "taken / total" and lists a table to those looking to play
-- only while it has fewer players than player_spots (the same for spectators). Members count: accepted accounts
-- with that role, and guests whose request was approved with it.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data:
--   INSERT INTO session_join_requests (request_id, session_id, user_id, wants)
--     VALUES (UUID(), '<one of your public tables>', (SELECT user_id FROM users WHERE display_name = '<someone else>'), 'spectator');
--   UPDATE session_cards SET player_spots = 4, spectator_spots = 2 WHERE session_id = '<one of your public tables>';

ALTER TABLE session_join_requests ADD COLUMN wants ENUM('player','spectator') NULL AFTER role;
