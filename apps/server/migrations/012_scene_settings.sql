-- 012_scene_settings.sql
-- What those who run a table choose for it (the Game master panel).
--
-- session_scenes.settings: { monsterHp: "numbers" | "bars" | "words" | "nothing" }, what players see of monsters' HP
--   (NULL: "words")
-- session_scenes.tokens (unchanged column): a token may now also hold  hpView, the same choice for that one alone
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Requires 006 and 009 (session_scenes). MySQL has no "ADD COLUMN IF NOT EXISTS": run once.

ALTER TABLE session_scenes
  ADD COLUMN settings JSON NULL AFTER fight;
