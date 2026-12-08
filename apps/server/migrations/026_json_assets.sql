-- 026_json_assets.sql
-- Library files may be JSON: the master's table of effects (Game master panel → System → Effects) is a JSON file kept in the
-- master's own Google Drive or OneDrive, and other masters' effects files can be imported from the library, a cloud or a link.
-- The file's contents never reach the database; only its row in user_assets does, as with every other file.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

ALTER TABLE user_assets MODIFY file_type ENUM('image','video','pdf','other','audio','json') NOT NULL;
