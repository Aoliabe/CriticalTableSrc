-- 054_hidden_macros.sql
-- Shared macros a person hides (2026-12-26): a row = that person keeps that shared macro out of their own bar; everyone else still sees it.
-- The server also runs this automatically on startup (apps/server/src/schema.ts).
-- Test data: none.
-- Cleanup: DROP TABLE session_macro_hidden;

CREATE TABLE IF NOT EXISTS session_macro_hidden (
  macro_id    INT         NOT NULL,
  person_key  VARCHAR(48) NOT NULL,
  PRIMARY KEY (macro_id, person_key),
  CONSTRAINT fk_macrohidden_macro FOREIGN KEY (macro_id) REFERENCES session_macros (macro_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
