-- 030_targetable_resources.sql
-- Targets and rolls, step A: which resources a roll with targets may change (damage or healing). The owner, admins and
-- masters switch it per resource (System -> Resources, targetIcon / noTargetIcon). New tables' "HP" starts targetable;
-- on existing tables, the first bar of each one becomes targetable when the column is added.
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: UPDATE session_resource_types SET targetable = 1 WHERE session_id = '<a session id>' AND name = 'Mana';

ALTER TABLE session_resource_types
  ADD COLUMN targetable TINYINT(1) NOT NULL DEFAULT 0 AFTER kind;

UPDATE session_resource_types r
  JOIN (SELECT session_id, MIN(resource_id) AS first
          FROM session_resource_types t
         WHERE kind = 'bar'
           AND sort_order = (SELECT MIN(sort_order) FROM session_resource_types s WHERE s.session_id = t.session_id AND s.kind = 'bar')
         GROUP BY session_id) f ON f.first = r.resource_id
   SET r.targetable = 1;
