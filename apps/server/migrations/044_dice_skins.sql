-- 044_dice_skins.sql
-- Dice skins (2026-12-10). Pictures are files of apps/web/assets/Dice; Admin -> Dice skins keeps the catalog (name, picture,
-- numbers' color, opacity, name gradient or a
-- picture of the name from apps/web/assets/claimDice), offers skins (until a day, or with no end), gives and takes them. Profile ->
-- Account -> Dice skin: the skins you have (pick one) and "Get more" (the offered ones). The dice panel's "Skin" sends
-- chat:send dice3d.skin = true; the server puts the picked skin's look (file, ink, opacity) on the message.
--   dice_skins          the catalog
--   user_dice_skins     the skins each account has (got from an offer, or given)
--   users.dice_skin     the picked skin, NULL: plain dice
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts), and adds the two Maré Tempestuosa skins
-- (offered, no end) to an empty catalog.
-- Test data (dev, 2026-12-10): PublicTester_b1 (user 4) got "mare" from Get more; picked it.
--   Remove: DELETE FROM user_dice_skins WHERE user_id = 4; UPDATE users SET dice_skin = NULL WHERE user_id = 4;
-- Cleanup:
--   DROP TABLE user_dice_skins; DROP TABLE dice_skins; ALTER TABLE users DROP COLUMN dice_skin;

ALTER TABLE users ADD COLUMN dice_skin VARCHAR(40) NULL;

CREATE TABLE IF NOT EXISTS dice_skins (
  skin_id     VARCHAR(40)  NOT NULL,
  name        VARCHAR(60)  NOT NULL,
  file        VARCHAR(120) NOT NULL,
  ink         CHAR(7)      NOT NULL DEFAULT '#f4f1e6',
  opacity     TINYINT      NOT NULL DEFAULT 100,
  name_file   VARCHAR(120) NULL,
  name_from   CHAR(7)      NULL,
  name_to     CHAR(7)      NULL,
  offered     TINYINT(1)   NOT NULL DEFAULT 0,
  offer_until DATE         NULL,
  created_at  TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (skin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS user_dice_skins (
  user_id INT         NOT NULL,
  skin_id VARCHAR(40) NOT NULL,
  got_at  TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, skin_id),
  CONSTRAINT fk_dice_skins_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO dice_skins (skin_id, name, file, opacity, offered) VALUES
  ('mare', 'Maré Tempestuosa', 'MareTempestuosa.png', 100, 1),
  ('mare-soft', 'Maré Tempestuosa (translúcida)', 'MareTempestuosaTransparent.png', 60, 1);
