-- 005_messages_created_index.sql
-- Index so the automatic chat cleanup (messages older than CHAT_KEEP_DAYS) doesn't scan the whole table.
--
-- The server adds it automatically on startup (apps/server/src/schema.ts, it checks first).
-- Running it by hand twice fails with "Duplicate key name", which is harmless.

ALTER TABLE session_messages ADD INDEX idx_messages_created (created_at);
