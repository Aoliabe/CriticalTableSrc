-- 022_map_drawings.sql
-- What's drawn on each map (Adventure panel -> Tools): areas, and by hand.
--
-- session_maps.drawings: [ { id, owner: "u:<user id>" | "g:<guest id>", who, kind, points: [{ x, y }], color, angle?, width?, secret?, under? } ]
-- secret: only for those who run the table; under: theirs, drawn under the fog
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

ALTER TABLE session_maps
  ADD COLUMN drawings JSON NULL AFTER light;
