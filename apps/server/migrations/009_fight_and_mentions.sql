-- 009_fight_and_mentions.sql
-- The turn order (initiative) of each table, effects on tokens, and mentions in the chat.
--
-- session_scenes.fight: { order: [ { id: <token>, init: <number or null> }, ... ], turn: <token or null>, round }
--   (NULL or an empty order: no fight)
-- session_scenes.tokens (unchanged column): each token may now also hold
--   effects: [ { id, name, turns: <number or null>, by: <person key>, fresh? } ]   and   initRoll: "1d20+8"
-- session_messages.kind: also 'event', something the table itself says ("Goblin: blind (1)", "@Nortella, it's your turn!")
-- session_messages.mentions: [ { name, key } ], the names written after an "@" and whose they are
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires 004 (session_messages) and 006 (session_scenes). MySQL has no "ADD COLUMN IF NOT EXISTS": run once.

ALTER TABLE session_scenes
  ADD COLUMN fight JSON NULL AFTER tokens;

ALTER TABLE session_messages
  ADD COLUMN mentions JSON NULL AFTER result,
  MODIFY kind ENUM('text','roll','event') NOT NULL DEFAULT 'text';
