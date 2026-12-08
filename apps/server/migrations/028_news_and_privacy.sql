-- 028_news_and_privacy.sql
-- News written on the admin page (News tab) for everyone's profile, and the privacy policy kept like the terms of service.
--
-- site_news.title / body / link: a news item written on the admin page (kind 'post'). Items of other kinds ('terms',
--                                 'privacy') leave them NULL: the page words them.
-- site_terms.doc:                 'terms' (the terms of service) or 'privacy' (the privacy policy, plain text). Publishing a new
--                                 privacy policy adds a news item (kind 'privacy') but asks nobody to agree again.
--                                 The first privacy row is Privacy.txt (plain text, put in on start).
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: INSERT INTO site_news (kind, title, body) VALUES ('post', 'Hello', 'A first news item from the admin page.');

ALTER TABLE site_news
  ADD COLUMN title      VARCHAR(200) NULL AFTER ref_id,
  ADD COLUMN body       TEXT         NULL AFTER title,
  ADD COLUMN link       VARCHAR(500) NULL AFTER body,
  ADD COLUMN created_by INT          NULL AFTER link;

ALTER TABLE site_terms
  ADD COLUMN doc VARCHAR(10) NOT NULL DEFAULT 'terms' AFTER terms_id;
