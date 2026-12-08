-- 010_private_messages.sql
-- Hidden tokens: what the chat says about them (rolls, effects) is only for those who run the table (owner, admins, masters).
--
-- session_messages.is_private: 1 = only for them; 0 = for everyone, like all messages until now
-- session_scenes.tokens (unchanged column): a token may now also hold  hidden: true
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires 004 and 009 (session_messages). MySQL has no "ADD COLUMN IF NOT EXISTS": run once.

ALTER TABLE session_messages
  ADD COLUMN is_private TINYINT(1) NOT NULL DEFAULT 0 AFTER mentions;
