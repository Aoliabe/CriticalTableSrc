-- 044_dice_skins.sql
-- Dice skins on the account (2026-12-09). The catalog is code (packages/shared/src/diceSkins.ts: id, picture, free or
-- claimable between dates for an event). Free skins aren't stored; skins claimed or given are. Profile -> Account ->
-- Dice skin picks one (GET /api/dice-skins, POST /api/dice-skins/choose {id|null}, POST /api/dice-skins/claim {id}).
-- A 3D throw from the dice panel asks for the skin (chat:send dice3d.skin = true); the server adds the account's pick.
--   users.dice_skin      the picked skin id, NULL: plain dice
--   user_dice_skins      the skins an account owns besides the free ones (claimed in an event, or given)
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none needed (free skins work for every account). To give one by hand:
--   INSERT IGNORE INTO user_dice_skins (user_id, skin_id) VALUES (<user id>, '<skin id>');
-- Cleanup:
--   DROP TABLE user_dice_skins; ALTER TABLE users DROP COLUMN dice_skin;

ALTER TABLE users ADD COLUMN dice_skin VARCHAR(40) NULL;

CREATE TABLE IF NOT EXISTS user_dice_skins (
  user_id INT         NOT NULL,
  skin_id VARCHAR(40) NOT NULL,
  got_at  TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, skin_id),
  CONSTRAINT fk_dice_skins_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
