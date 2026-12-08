-- 027_terms_and_news.sql
-- The terms of service everyone must accept, news items in everyone's profile, and the site's language of each account.
--
-- users.terms_accepted: 1 when they accepted the terms in force. Back to 0 for everyone when the admin page publishes new
--                       terms (a small fix doesn't). Until then the profile shows the terms and asks for "I agree".
-- users.language:       the site's language they last used ('en', 'pt'; NULL: never chose, counts as English). The admin page's
--                       newsletter can go only to those of one language.
-- site_terms:           one row per version of the terms; the newest is in force. updated_at: a small fix made in place.
--                       The first row is termsOfService.txt (the server puts it in on start when empty).
-- site_news:            news items shown in every profile's news panel, newest first. kind 'terms': new terms (ref_id = the
--                       site_terms row); clicking it opens them.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- (users.terms_accepted may exist already: it was added by hand on the development database. Then skip that line.)

ALTER TABLE users
  ADD COLUMN terms_accepted TINYINT(1) NOT NULL DEFAULT 0 AFTER newsletter;
ALTER TABLE users
  ADD COLUMN language       VARCHAR(5) NULL               AFTER terms_accepted;

CREATE TABLE IF NOT EXISTS site_terms (
  terms_id   INT        NOT NULL AUTO_INCREMENT,
  body       MEDIUMTEXT NOT NULL,
  created_by INT        NULL,
  created_at TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME   NULL,
  PRIMARY KEY (terms_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS site_news (
  news_id    INT         NOT NULL AUTO_INCREMENT,
  kind       VARCHAR(20) NOT NULL,
  ref_id     INT         NULL,
  created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (news_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
