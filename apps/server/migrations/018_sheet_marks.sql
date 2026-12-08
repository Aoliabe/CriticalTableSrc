-- 018_sheet_marks.sql
-- Corrections of what can be rolled on fillable PDF sheets. Each row belongs to a person (user_id: for their own characters) or to a
-- table (session_id: by whoever runs it, for everyone's sheets there).
--
-- model: the SHA-256 of the sheet's field names, so all sheets with the same fields share it
-- marks: { "<field>": { kind: none | d20 | dice | initiative | hit | damage | critical, label? } }
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

CREATE TABLE IF NOT EXISTS sheet_marks (
  mark_id    INT       NOT NULL AUTO_INCREMENT,
  user_id    INT       NULL,
  session_id CHAR(36)  NULL,
  model      CHAR(64)  NOT NULL,
  marks      JSON      NOT NULL,
  updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (mark_id),
  UNIQUE KEY uq_marks_user (user_id, model),
  UNIQUE KEY uq_marks_session (session_id, model),
  CONSTRAINT fk_marks_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_marks_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
