-- 020_logins_ended.sql
-- Changing the password ends every login of that account, on every device.
--
-- users.logins_ended: how often that happened. Each login carries the number it was made at; only the newest one counts.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

ALTER TABLE users
  ADD COLUMN logins_ended INT NOT NULL DEFAULT 0 AFTER password;
