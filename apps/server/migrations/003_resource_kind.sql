-- 003_resource_kind.sql
-- A resource is either a bar (current / max, like HP or Mana)
-- or a single value (one number, like Defense or Speed).
-- Existing resources become bars, which is how they behaved before.
--
-- The server adds this column automatically on startup (apps/server/src/schema.ts,
-- it checks information_schema first). Running it by hand twice fails with
-- "Duplicate column name 'kind'", which is harmless.

ALTER TABLE session_resource_types
  ADD COLUMN kind ENUM('bar','value') NOT NULL DEFAULT 'bar' AFTER color;
