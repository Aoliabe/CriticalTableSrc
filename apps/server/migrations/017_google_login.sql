-- 017_google_login.sql
-- Logging in with Google.
--
-- users.google_id (it was there, unused): Google's own number for that person ("sub"); NULL: not connected
-- users.password: may now be NULL, for accounts made with Google that never set one
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

ALTER TABLE users
  MODIFY password VARCHAR(255) NULL;
