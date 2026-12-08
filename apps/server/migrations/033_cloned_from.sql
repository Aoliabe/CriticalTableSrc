-- 033_cloned_from.sql
-- Copying files kept in someone's cloud (2026-12-02). A file a friend shares (or one made public) that lives in their Google
-- Drive or OneDrive can now be copied: the copier's browser fetches it (the server reads it with the owner's account, as it
-- already does to show it) and saves it into the copier's own Drive/OneDrive, as a new library item of theirs. `cloned_from`
-- says which item it was copied from, so copying it again says "already there", and an admin can follow copies of a file.
-- Links are still cloned as before (a new row with the same link), without this column.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none needed; share a Drive/OneDrive file with friends, and press "Clone" on it from a friend's account.
-- Cleanup: ALTER TABLE user_assets DROP FOREIGN KEY fk_assets_cloned_from; ALTER TABLE user_assets DROP COLUMN cloned_from;

ALTER TABLE user_assets ADD COLUMN cloned_from INT NULL AFTER link;
ALTER TABLE user_assets ADD CONSTRAINT fk_assets_cloned_from FOREIGN KEY (cloned_from) REFERENCES user_assets (asset_id) ON DELETE SET NULL;
