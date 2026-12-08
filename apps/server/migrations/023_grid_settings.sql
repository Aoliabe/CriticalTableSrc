-- 023_grid_settings.sql
-- The grid of each map (Game master panel -> Maps -> Grid). It was kept in session_maps.grid, which stays as it was, unused.
--
-- The old grid_settings knew maps by a number they never had (asset_id), and nothing could be saved in it. It's replaced by one that
-- knows them by session_maps.map_id. Run the RENAME only if it's the old one (it has a column asset_id); an empty one may be dropped.
-- The server does all of this automatically on startup (apps/server/src/schema.ts).

RENAME TABLE grid_settings TO grid_settings_old;

CREATE TABLE grid_settings (
  map_id     CHAR(36)    NOT NULL,
  grid_type  VARCHAR(12) NOT NULL,
  cell_width DOUBLE      NOT NULL,
  cell_height DOUBLE     NOT NULL,
  x_offset   DOUBLE      NOT NULL DEFAULT 0,
  y_offset   DOUBLE      NOT NULL DEFAULT 0,
  show_grid  TINYINT(1)  NOT NULL DEFAULT 0,
  grid_color CHAR(7)     NOT NULL,
  grid_alpha DOUBLE      NOT NULL,
  per_cell   DOUBLE      NOT NULL,
  unit       VARCHAR(4)  NOT NULL,
  diagonals  VARCHAR(12) NOT NULL,
  updated_at TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (map_id),
  CONSTRAINT fk_grid_map FOREIGN KEY (map_id) REFERENCES session_maps (map_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO grid_settings (map_id, grid_type, cell_width, cell_height, x_offset, y_offset, show_grid, grid_color, grid_alpha, per_cell, unit, diagonals)
SELECT map_id, COALESCE(grid->>'$.type', 'orthogonal'), COALESCE(grid->>'$.width', 70), COALESCE(grid->>'$.height', grid->>'$.width', 70), COALESCE(grid->>'$.xOffset', 0), COALESCE(grid->>'$.yOffset', 0),
       IF(grid->>'$.show' = 'true', 1, 0), COALESCE(grid->>'$.color', '#000000'), COALESCE(grid->>'$.alpha', 0.6),
       COALESCE(grid->>'$.perCell', 5), COALESCE(grid->>'$.unit', 'ft'), COALESCE(grid->>'$.diagonals', 'one')
  FROM session_maps
 WHERE JSON_TYPE(grid) = 'OBJECT';
