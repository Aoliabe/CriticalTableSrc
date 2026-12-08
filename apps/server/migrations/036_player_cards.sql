-- 036_player_cards.sql
-- The public player card (profile → Account → Public card): a bio, player or master, languages, systems, the hours
-- someone can play, "looking for a table", and who may see it. Picture, name and "member since" come from the account.
-- Characters choose to be on the card, each with a short line about them.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data:
--   INSERT INTO player_cards (user_id, bio, i_am, languages, systems, looking, seen_by)
--     VALUES (<your user id>, 'Plays on Fridays.', 'both', 'pt,en', 'D&D 5e,Tormenta20', 1, 'public');
--   UPDATE user_characters SET on_card = 1, card_note = 'Half-elf bard' WHERE character_id = <one of yours>;

CREATE TABLE IF NOT EXISTS player_cards (
  user_id    INT          NOT NULL,
  bio        VARCHAR(300) NOT NULL DEFAULT '',
  i_am       ENUM('player','master','both') NULL,
  languages  VARCHAR(60)  NOT NULL DEFAULT '',        -- language codes, comma-separated
  systems    VARCHAR(400) NOT NULL DEFAULT '',        -- names typed by the player, comma-separated
  hours      VARCHAR(168) NOT NULL DEFAULT '',        -- 168 x "0"/"1": the week in UTC, Sunday 00:00 first
  looking    TINYINT(1)   NOT NULL DEFAULT 0,         -- looking for a table
  seen_by    SET('public','friends','guild','played') NOT NULL DEFAULT 'friends,played',
  updated_at TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_cards_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE user_characters
  ADD COLUMN on_card   TINYINT(1)   NOT NULL DEFAULT 0 AFTER public_sheet,
  ADD COLUMN card_note VARCHAR(140) NULL              AFTER on_card;
