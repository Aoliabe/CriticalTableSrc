-- 031_portraits_from_tokens.sql
-- No new columns. Characters made at a table from a dropped picture were saved without one (the picture reached the owner's
-- library only after the token), and a token's new picture never reached its character. Since 2026-12-01 the server gives a
-- character with no picture its token's (characters.service.ts `takePicture`). This fills the ones from before: each character
-- with no picture takes the picture of one of its tokens, if that picture is in the character owner's library (unframed: the
-- profile frames it again).
--
-- Run ONCE by hand (not on startup: it would bring back pictures people removed on purpose). Running it again only touches
-- characters that still have no picture.
-- Test data: UPDATE user_characters SET portrait_asset = NULL WHERE character_id = <an id whose token has a library picture>;

UPDATE user_characters c
  JOIN (SELECT jt.character_id, MIN(jt.lib) AS lib
          FROM session_maps m,
               JSON_TABLE(m.tokens, '$[*]' COLUMNS (character_id INT PATH '$.character', lib INT PATH '$.asset.lib')) jt
         WHERE jt.character_id IS NOT NULL AND jt.lib IS NOT NULL
         GROUP BY jt.character_id) t ON t.character_id = c.character_id
  JOIN user_assets a ON a.asset_id = t.lib AND a.user_id = c.user_id AND a.file_type IN ('image', 'video')
   SET c.portrait_asset = a.asset_id, c.portrait_scale = 1, c.portrait_x = 0, c.portrait_y = 0
 WHERE c.portrait_asset IS NULL;
