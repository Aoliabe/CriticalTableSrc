// schema.ts — builds the database: the original tables when it's empty, then those added later (safe on every start).
import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";
import { pool } from "./core/db";

/** An empty database (a new homolog, a reset, the tests) first gets the tables from before 001: migrations/000. */
async function ensureBaseTables() {
  const [rows]: any = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('users', 'sessions')");
  if (Number(rows[0].n) === 2) return;
  const sql = fs.readFileSync(path.resolve(__dirname, "../migrations/000_base_schema.sql"), "utf8");
  // the file holds many statements: a connection of its own that allows that (the pool doesn't, on purpose)
  const c = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
    multipleStatements: true,
  });
  try { await c.query(sql); } finally { await c.end(); }
  console.log("Empty database: created the base tables (migrations/000_base_schema.sql).");
}

export async function ensureSchema() {
  await ensureBaseTables();
  // Shareable invite links: anyone with the link joins the session with the link's role.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_invite_links (
      token       VARCHAR(64) NOT NULL,
      session_id  CHAR(36)    NOT NULL,
      role        ENUM('master','player','spectator') NOT NULL DEFAULT 'player',
      created_by  INT         NULL,
      created_at  TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
      expires_at  DATETIME    NULL,
      revoked     TINYINT(1)  NOT NULL DEFAULT 0,
      uses        INT         NOT NULL DEFAULT 0,
      PRIMARY KEY (token),
      KEY idx_invite_links_session (session_id),
      CONSTRAINT fk_invite_links_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // Resources a token can track in a session (HP, Mana, Ammo…), chosen by the owner/admin/master.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_resource_types (
      resource_id INT         NOT NULL AUTO_INCREMENT,
      session_id  CHAR(36)    NOT NULL,
      name        VARCHAR(20) NOT NULL,
      color       CHAR(7)     NOT NULL DEFAULT '#e53935',
      sort_order  INT         NOT NULL DEFAULT 0,
      PRIMARY KEY (resource_id),
      KEY idx_resource_types_session (session_id),
      CONSTRAINT fk_resource_types_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 004: the table chat (text messages and dice rolls), kept per session.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_messages (
      message_id  BIGINT       NOT NULL AUTO_INCREMENT,
      session_id  CHAR(36)     NOT NULL,
      author_key  VARCHAR(48)  NOT NULL,
      author_name VARCHAR(100) NOT NULL,
      kind        ENUM('text','roll') NOT NULL DEFAULT 'text',
      body        VARCHAR(1000) NOT NULL,
      result      JSON         NULL,
      created_at  TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (message_id),
      KEY idx_messages_session (session_id, message_id),
      CONSTRAINT fk_messages_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 003: a resource is either a bar (current / max, like HP) or a single value (like Defense).
  await addColumnIfMissing("session_resource_types", "kind",
    "ENUM('bar','value') NOT NULL DEFAULT 'bar' AFTER color");

  // 006: what's on the table (map, grid, tokens), so it survives server restarts. One row per session;
  // the images themselves aren't stored here — only their fingerprint and where to fetch them.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_scenes (
      session_id  CHAR(36)  NOT NULL,
      background  JSON      NULL,
      grid        JSON      NULL,
      tokens      JSON      NULL,
      updated_at  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (session_id),
      CONSTRAINT fk_scenes_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 007: characters live with their user (reusable across sessions and one-shots). Level 1: a name,
  // a picture and sheet files (PDF or images) from the user's own library; tokens can link to one.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_characters (
      character_id   INT          NOT NULL AUTO_INCREMENT,
      user_id        INT          NOT NULL,
      name           VARCHAR(60)  NOT NULL,
      portrait_asset INT          NULL,
      public_sheet   TINYINT(1)   NOT NULL DEFAULT 0,
      created_at     TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at     TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (character_id),
      KEY idx_characters_user (user_id),
      CONSTRAINT fk_characters_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
      CONSTRAINT fk_characters_portrait FOREIGN KEY (portrait_asset) REFERENCES user_assets (asset_id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS character_files (
      character_id INT       NOT NULL,
      asset_id     INT       NOT NULL,
      added_at     TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (character_id, asset_id),
      CONSTRAINT fk_charfiles_character FOREIGN KEY (character_id) REFERENCES user_characters (character_id) ON DELETE CASCADE,
      CONSTRAINT fk_charfiles_asset FOREIGN KEY (asset_id) REFERENCES user_assets (asset_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 008: how a character's picture is framed in its circle (zoom and position), like the profile picture.
  await addColumnIfMissing("user_characters", "portrait_scale", "DOUBLE NOT NULL DEFAULT 1 AFTER portrait_asset");
  await addColumnIfMissing("user_characters", "portrait_x", "DOUBLE NOT NULL DEFAULT 0 AFTER portrait_scale");
  await addColumnIfMissing("user_characters", "portrait_y", "DOUBLE NOT NULL DEFAULT 0 AFTER portrait_x");

  // 009: the turn order of each table, messages the table itself says, and who a message mentions.
  await addColumnIfMissing("session_scenes", "fight", "JSON NULL AFTER tokens");
  await addColumnIfMissing("session_messages", "mentions", "JSON NULL AFTER result");
  await pool.query("ALTER TABLE session_messages MODIFY kind ENUM('text','roll','event') NOT NULL DEFAULT 'text'");

  // 010: messages only for those who run the table (about hidden tokens).
  await addColumnIfMissing("session_messages", "is_private", "TINYINT(1) NOT NULL DEFAULT 0 AFTER mentions");

  // 011: notes of a session: private to their author until shared.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_notes (
      note_id     INT          NOT NULL AUTO_INCREMENT,
      session_id  CHAR(36)     NOT NULL,
      author_key  VARCHAR(48)  NOT NULL,
      author_name VARCHAR(100) NOT NULL,
      title       VARCHAR(80)  NOT NULL DEFAULT '',
      body        TEXT         NOT NULL,
      shared      TINYINT(1)   NOT NULL DEFAULT 0,
      created_at  TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (note_id),
      KEY idx_notes_session (session_id, author_key),
      CONSTRAINT fk_notes_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 012: what was chosen for each table (what players see of monsters' HP).
  await addColumnIfMissing("session_scenes", "settings", "JSON NULL AFTER fight");

  // 013: several maps per session. What was on each table becomes its first map (the old columns stay as they were).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_maps (
      map_id     CHAR(36)    NOT NULL,
      session_id CHAR(36)    NOT NULL,
      name       VARCHAR(60) NOT NULL,
      sort_order INT         NOT NULL DEFAULT 0,
      background JSON        NULL,
      grid       JSON        NULL,
      tokens     JSON        NULL,
      fight      JSON        NULL,
      created_at TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (map_id),
      KEY idx_maps_session (session_id, sort_order),
      CONSTRAINT fk_maps_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await addColumnIfMissing("session_scenes", "active_map", "CHAR(36) NULL AFTER settings");
  await pool.query(`
    INSERT INTO session_maps (map_id, session_id, name, background, grid, tokens, fight)
      SELECT UUID(), ss.session_id, 'Map 1', ss.background, ss.grid, ss.tokens, ss.fight
        FROM session_scenes ss
       WHERE NOT EXISTS (SELECT 1 FROM session_maps m WHERE m.session_id = ss.session_id)`);

  // 014: handouts of a session.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_handouts (
      handout_id INT          NOT NULL AUTO_INCREMENT,
      session_id CHAR(36)     NOT NULL,
      title      VARCHAR(80)  NOT NULL DEFAULT '',
      body       TEXT         NOT NULL,
      asset      JSON         NULL,
      shown_to   JSON         NULL,
      created_at TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (handout_id),
      KEY idx_handouts_session (session_id),
      CONSTRAINT fk_handouts_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 015: the fog of war on each map.
  await addColumnIfMissing("session_maps", "fog", "JSON NULL AFTER fight");

  // 016: how much light there is on each map.
  await addColumnIfMissing("session_maps", "light", "VARCHAR(10) NOT NULL DEFAULT 'normal' AFTER fog");

  // 017: accounts that log in with Google have no password.
  const [password]: any = await pool.query(
    "SELECT IS_NULLABLE AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'password'");
  if (password[0]?.n === "NO") await pool.query("ALTER TABLE users MODIFY password VARCHAR(255) NULL");
  await addColumnIfMissing("users", "google_id", "VARCHAR(255) NULL UNIQUE AFTER user_id");

  // 018: what people corrected on the sheets of a model.
  await pool.query(`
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 019: logging in with Discord, and the channel a table posts in.
  await addColumnIfMissing("users", "discord_id", "VARCHAR(32) NULL UNIQUE AFTER google_id");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_discord (
      session_id    CHAR(36)     NOT NULL,
      webhook_id    VARCHAR(32)  NOT NULL,
      webhook_token VARCHAR(128) NOT NULL,
      guild_id      VARCHAR(32)  NULL,
      channel_id    VARCHAR(32)  NOT NULL,
      settings      JSON         NOT NULL,
      connected_by  INT          NULL,
      created_at    TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (session_id),
      CONSTRAINT fk_discord_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE,
      CONSTRAINT fk_discord_user FOREIGN KEY (connected_by) REFERENCES users (user_id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 020: changing the password ends every login.
  await addColumnIfMissing("users", "logins_ended", "INT NOT NULL DEFAULT 0 AFTER password");

  // 021: music of a session; people's libraries may hold it too.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_tracks (
      track_id   INT         NOT NULL AUTO_INCREMENT,
      session_id CHAR(36)    NOT NULL,
      title      VARCHAR(80) NOT NULL,
      seconds    DOUBLE      NOT NULL,
      asset      JSON        NOT NULL,
      sort_order INT         NOT NULL DEFAULT 0,
      created_at TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (track_id),
      KEY idx_tracks_session (session_id, sort_order),
      CONSTRAINT fk_tracks_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_music (
      session_id CHAR(36) NOT NULL,
      state      JSON     NOT NULL,
      PRIMARY KEY (session_id),
      CONSTRAINT fk_music_session FOREIGN KEY (session_id)
        REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  const [kinds]: any = await pool.query(
    "SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_assets' AND COLUMN_NAME = 'file_type'");
  // 021 took audio; 026 takes json too
  if (kinds[0] && !String(kinds[0].t).includes("'json'"))
    await pool.query("ALTER TABLE user_assets MODIFY file_type ENUM('image','video','pdf','other','audio','json') NOT NULL");

  // 022: what's drawn on each map.
  await addColumnIfMissing("session_maps", "drawings", "JSON NULL AFTER light");

  // 023: the grid of each map. The old table knew maps by a number they never had; nothing could be saved in it.
  if (!(await hasColumn("grid_settings", "map_id"))) {
    if (await hasColumn("grid_settings", "asset_id")) {
      const [kept]: any = await pool.query("SELECT 1 FROM grid_settings LIMIT 1");
      await pool.query(kept.length ? "RENAME TABLE grid_settings TO grid_settings_old" : "DROP TABLE grid_settings");
    }
    await pool.query(`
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  }
  await pool.query(`
    INSERT INTO grid_settings (map_id, grid_type, cell_width, cell_height, x_offset, y_offset, show_grid, grid_color, grid_alpha, per_cell, unit, diagonals)
    SELECT map_id, COALESCE(grid->>'$.type', 'orthogonal'), COALESCE(grid->>'$.width', 70), COALESCE(grid->>'$.height', grid->>'$.width', 70), COALESCE(grid->>'$.xOffset', 0), COALESCE(grid->>'$.yOffset', 0),
           IF(grid->>'$.show' = 'true', 1, 0), COALESCE(grid->>'$.color', '#000000'), COALESCE(grid->>'$.alpha', 0.6),
           COALESCE(grid->>'$.perCell', 5), COALESCE(grid->>'$.unit', 'ft'), COALESCE(grid->>'$.diagonals', 'one')
      FROM session_maps
     WHERE JSON_TYPE(grid) = 'OBJECT'
       AND NOT EXISTS (SELECT 1 FROM grid_settings g WHERE g.map_id = session_maps.map_id)`);

  // 024: what's typed in the fields of a character's PDF sheet, shown over what the file says.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS character_sheet_values (
      character_id INT       NOT NULL,
      asset_id     INT       NOT NULL,
      field_values JSON      NOT NULL,
      updated_at   TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (character_id, asset_id),
      CONSTRAINT fk_sheetvalues_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 025: reports, takedowns, bans, the admin page and the newsletter.
  await addColumnIfMissing("users", "is_admin", "TINYINT(1) NOT NULL DEFAULT 0 AFTER logins_ended");
  await addColumnIfMissing("users", "banned_at", "DATETIME NULL AFTER is_admin");
  await addColumnIfMissing("users", "newsletter", "TINYINT(1) NOT NULL DEFAULT 0 AFTER banned_at");
  await addColumnIfMissing("user_assets", "taken_down_at", "DATETIME NULL");
  await addColumnIfMissing("user_assets", "takedown_reason", "VARCHAR(500) NULL");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS asset_reports (
      report_id       INT           NOT NULL AUTO_INCREMENT,
      asset_id        INT           NULL,
      owner_id        INT           NULL,
      owner_email     VARCHAR(255)  NOT NULL,
      owner_name      VARCHAR(255)  NOT NULL,
      reporter_id     INT           NULL,
      reason          VARCHAR(20)   NOT NULL,
      details         VARCHAR(1000) NOT NULL DEFAULT '',
      asset_title     VARCHAR(255)  NULL,
      asset_link      VARCHAR(512)  NOT NULL,
      asset_provider  VARCHAR(50)   NOT NULL,
      asset_type      VARCHAR(20)   NOT NULL,
      status          ENUM('open','dismissed','actioned') NOT NULL DEFAULT 'open',
      created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      handled_by      INT           NULL,
      handled_at      DATETIME      NULL,
      ncmec_report_id VARCHAR(40)   NULL,
      PRIMARY KEY (report_id),
      UNIQUE KEY uq_report_once (asset_id, reporter_id),
      KEY idx_reports_status (status, created_at),
      CONSTRAINT fk_report_asset FOREIGN KEY (asset_id) REFERENCES user_assets (asset_id) ON DELETE SET NULL,
      CONSTRAINT fk_report_owner FOREIGN KEY (owner_id) REFERENCES users (user_id) ON DELETE SET NULL,
      CONSTRAINT fk_report_reporter FOREIGN KEY (reporter_id) REFERENCES users (user_id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS banned_emails (
      email      VARCHAR(255) NOT NULL,
      reason     VARCHAR(500) NOT NULL DEFAULT '',
      banned_by  INT          NULL,
      created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_actions (
      action_id  INT          NOT NULL AUTO_INCREMENT,
      admin_id   INT          NULL,
      action     VARCHAR(30)  NOT NULL,
      target     VARCHAR(255) NOT NULL,
      note       VARCHAR(500) NOT NULL DEFAULT '',
      created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (action_id),
      KEY idx_actions_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 027: the terms of service, news items in the profile, and each account's language.
  await addColumnIfMissing("users", "terms_accepted", "TINYINT(1) NOT NULL DEFAULT 0 AFTER newsletter");
  await addColumnIfMissing("users", "language", "VARCHAR(5) NULL AFTER terms_accepted");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_terms (
      terms_id   INT        NOT NULL AUTO_INCREMENT,
      body       MEDIUMTEXT NOT NULL,
      created_by INT        NULL,
      created_at TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME   NULL,
      PRIMARY KEY (terms_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_news (
      news_id    INT         NOT NULL AUTO_INCREMENT,
      kind       VARCHAR(20) NOT NULL,
      ref_id     INT         NULL,
      created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (news_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  // 028: news written on the admin page, and the privacy policy kept like the terms.
  await addColumnIfMissing("site_news", "title", "VARCHAR(200) NULL AFTER ref_id");
  await addColumnIfMissing("site_news", "body", "TEXT NULL AFTER title");
  await addColumnIfMissing("site_news", "link", "VARCHAR(500) NULL AFTER body");
  await addColumnIfMissing("site_news", "created_by", "INT NULL AFTER link");
  await addColumnIfMissing("site_terms", "doc", "VARCHAR(10) NOT NULL DEFAULT 'terms' AFTER terms_id");
  await firstTerms();
  await firstPrivacy();
  // 029: scenes with maps inside, walls, and where players come in.
  await addColumnIfMissing("session_maps", "pictures", "JSON NULL AFTER background");
  await addColumnIfMissing("session_maps", "walls", "JSON NULL AFTER pictures");
  await addColumnIfMissing("session_maps", "entrance", "JSON NULL AFTER walls");
  // 030: resources a roll with targets may change; the first bar of each table starts targetable.
  if (!(await hasColumn("session_resource_types", "targetable"))) {
    await pool.query("ALTER TABLE session_resource_types ADD COLUMN targetable TINYINT(1) NOT NULL DEFAULT 0 AFTER kind");
    await pool.query(`
      UPDATE session_resource_types r
        JOIN (SELECT session_id, MIN(resource_id) AS first FROM session_resource_types t
               WHERE kind = 'bar' AND sort_order = (SELECT MIN(sort_order) FROM session_resource_types s WHERE s.session_id = t.session_id AND s.kind = 'bar')
               GROUP BY session_id) f ON f.first = r.resource_id
         SET r.targetable = 1`);
  }

  // 032: tables that control character sheet changes: sheet versions, and the one each table uses.
  await addColumnIfMissing("sessions", "control_sheets", "TINYINT(1) NOT NULL DEFAULT 0 AFTER active_scene_id");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS character_sheet_versions (
      version_id   INT        NOT NULL AUTO_INCREMENT,
      character_id INT        NOT NULL,
      asset_id     INT        NOT NULL,
      field_values JSON       NOT NULL,
      draft        TINYINT(1) NOT NULL DEFAULT 0,
      created_at   TIMESTAMP  NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at   TIMESTAMP  NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (version_id),
      KEY idx_versions_file (character_id, asset_id),
      CONSTRAINT fk_versions_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_sheet_choices (
      session_id   CHAR(36)  NOT NULL,
      character_id INT       NOT NULL,
      asset_id     INT       NOT NULL,
      version_id   INT       NULL,
      chosen_by    INT       NULL,
      chosen_at    TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (session_id, character_id),
      CONSTRAINT fk_choices_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE,
      CONSTRAINT fk_choices_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE,
      CONSTRAINT fk_choices_version FOREIGN KEY (version_id) REFERENCES character_sheet_versions (version_id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 036: the public player card (profile → Account → Public card).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS player_cards (
      user_id    INT          NOT NULL,
      bio        VARCHAR(300) NOT NULL DEFAULT '',
      i_am       ENUM('player','master','both') NULL,
      languages  VARCHAR(60)  NOT NULL DEFAULT '',
      systems    VARCHAR(400) NOT NULL DEFAULT '',
      hours      VARCHAR(168) NOT NULL DEFAULT '',
      looking    TINYINT(1)   NOT NULL DEFAULT 0,
      seen_by    SET('public','friends','guild','played') NOT NULL DEFAULT 'friends,played',
      updated_at TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id),
      CONSTRAINT fk_cards_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await addColumnIfMissing("user_characters", "on_card", "TINYINT(1) NOT NULL DEFAULT 0 AFTER public_sheet");
  await addColumnIfMissing("user_characters", "card_note", "VARCHAR(140) NULL AFTER on_card");

  // 038: what a request to join asks for (to play or to watch).
  await addColumnIfMissing("session_join_requests", "wants", "ENUM('player','spectator') NULL AFTER role");

  // 037: public tables and the Session Finder (profile → Social → Session Finder).
  await addColumnIfMissing("sessions", "public", "TINYINT(1) NOT NULL DEFAULT 0 AFTER control_sheets");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_cards (
      session_id      CHAR(36)     NOT NULL,
      system_name     VARCHAR(40)  NOT NULL DEFAULT '',
      languages       VARCHAR(60)  NOT NULL DEFAULT '',
      hours           VARCHAR(168) NOT NULL DEFAULT '',
      about           VARCHAR(300) NOT NULL DEFAULT '',
      player_spots    TINYINT      NOT NULL DEFAULT 0,
      spectator_spots TINYINT      NOT NULL DEFAULT 0,
      updated_at      TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (session_id),
      CONSTRAINT fk_session_cards_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 035: blocking someone (profile → Social).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_blocks (
      user_id    INT       NOT NULL,
      blocked_id INT       NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, blocked_id),
      KEY idx_blocks_blocked (blocked_id),
      CONSTRAINT fk_blocks_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE,
      CONSTRAINT fk_blocks_blocked FOREIGN KEY (blocked_id) REFERENCES users (user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 033: a library item copied from someone's shared cloud file says which one it came from.
  if (!(await hasColumn("user_assets", "cloned_from"))) {
    await pool.query("ALTER TABLE user_assets ADD COLUMN cloned_from INT NULL AFTER link");
    await pool.query("ALTER TABLE user_assets ADD CONSTRAINT fk_assets_cloned_from FOREIGN KEY (cloned_from) REFERENCES user_assets (asset_id) ON DELETE SET NULL");
  }

  // 034: pinned resources show in the token card's head; the tables before it showed all theirs (at most 8).
  if (!(await hasColumn("session_resource_types", "pinned"))) {
    await pool.query("ALTER TABLE session_resource_types ADD COLUMN pinned TINYINT(1) NOT NULL DEFAULT 0 AFTER targetable");
    await pool.query("UPDATE session_resource_types SET pinned = 1");
  }

  // 039: what effects, damage and costs do to a resource goes into the character's sheet too; bars start so, single values not.
  if (!(await hasColumn("session_resource_types", "to_sheet"))) {
    await pool.query("ALTER TABLE session_resource_types ADD COLUMN to_sheet TINYINT(1) NOT NULL DEFAULT 0 AFTER pinned");
    await pool.query("UPDATE session_resource_types SET to_sheet = 1 WHERE kind = 'bar'");
  }

  // 040: the tutorial: site-wide settings (which table is its template), copies of it per person, and the account that owns them.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_settings (
      name       VARCHAR(40)  NOT NULL,
      value      VARCHAR(255) NOT NULL,
      updated_at TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  if (!(await hasColumn("sessions", "tutorial_of"))) {
    await pool.query(`ALTER TABLE sessions ADD COLUMN tutorial_of CHAR(36) NULL, ADD COLUMN tutorial_for INT NULL, ADD KEY idx_sessions_tutorial_for (tutorial_for),
      ADD CONSTRAINT fk_sessions_tutorial_of FOREIGN KEY (tutorial_of) REFERENCES sessions (session_id) ON DELETE SET NULL,
      ADD CONSTRAINT fk_sessions_tutorial_for FOREIGN KEY (tutorial_for) REFERENCES users (user_id) ON DELETE CASCADE`);
  }
  const [master]: any = await pool.query("SELECT 1 FROM site_settings WHERE name = 'tutorial_master'");
  if (!master.length) {
    // nobody signs in as it: no email, no password, no Google or Discord. A real account already named so keeps its name.
    const [named]: any = await pool.query("SELECT user_id, email, password, google_id, discord_id FROM users WHERE display_name = 'Mestre Tutorial'");
    const mine = named.find((u: any) => !u.email && !u.password && !u.google_id && !u.discord_id);
    const name = named.length && !mine ? `Mestre Tutorial ${Date.now() % 10000}` : "Mestre Tutorial";
    const id = mine?.user_id ?? ((await pool.query("INSERT INTO users (display_name, terms_accepted) VALUES (?, 1)", [name])) as any)[0].insertId;
    await pool.query("INSERT INTO site_settings (name, value) VALUES ('tutorial_master', ?)", [String(id)]);
  }

  // 041: lights the master puts on each map.
  await addColumnIfMissing("session_maps", "lights", "JSON NULL AFTER light");

  // 042: twilight and darkness the master paints on each map.
  await addColumnIfMissing("session_maps", "shades", "JSON NULL AFTER fog");

  // 043: light tables (one map, tokens, chat, resources); they may become full, never back.
  await addColumnIfMissing("sessions", "mode", "ENUM('full','light') NOT NULL DEFAULT 'full' AFTER public");

  // 044: dice skins: the catalog (admin page), the skins each account has, the one it picked.
  await addColumnIfMissing("users", "dice_skin", "VARCHAR(40) NULL");
  await pool.query(`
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
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  await addColumnIfMissing("dice_skins", "name_file", "VARCHAR(120) NULL");
  // 045: a skin's glass (JSON: refraction, tint by thickness, glow, frost, color fringes); NULL: plain
  await addColumnIfMissing("dice_skins", "glass", "VARCHAR(400) NULL AFTER opacity");
  // 046: the numbers' font (a file of apps/web/assets/Dice/fonts; NULL: default) and opacity
  await addColumnIfMissing("dice_skins", "font", "VARCHAR(120) NULL AFTER opacity");
  await addColumnIfMissing("dice_skins", "ink_opacity", "TINYINT NOT NULL DEFAULT 100 AFTER font");
  if (!((await pool.query("SELECT 1 FROM dice_skins LIMIT 1")) as any)[0].length)
    await pool.query(`INSERT IGNORE INTO dice_skins (skin_id, name, file, opacity, offered) VALUES
      ('mare', 'Maré Tempestuosa', 'MareTempestuosa.png', 100, 1),
      ('mare-soft', 'Maré Tempestuosa (translúcida)', 'MareTempestuosaTransparent.png', 60, 1)`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_dice_skins (
      user_id INT         NOT NULL,
      skin_id VARCHAR(40) NOT NULL,
      got_at  TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, skin_id),
      CONSTRAINT fk_dice_skins_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 047: what a JSON file is made as ("sheet": saved by the sheet workshop; its shelf lists the public ones)
  await addColumnIfMissing("user_assets", "json_kind", "VARCHAR(16) NULL AFTER file_type");

  // 048: characters made for a monster's token (or its copies) aren't among their owner's, and go with their last token.
  await addColumnIfMissing("user_characters", "for_token", "TINYINT(1) NOT NULL DEFAULT 0 AFTER public_sheet");

  // 049: the kinds of token that have a resource (NULL: all of them).
  await addColumnIfMissing("session_resource_types", "for_kinds", "VARCHAR(20) NULL AFTER to_sheet");

  // 050: a scene's exits: areas that lead to other scenes (its entrance is an area too now, in the same column).
  await addColumnIfMissing("session_maps", "exits", "JSON NULL AFTER entrance");

  // 051: what a table's converter made of a character's file, kept beside the character for its owner's profile.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS character_sheet_shadows (
      character_id INT         NOT NULL,
      asset_id     INT         NOT NULL,
      made_by      VARCHAR(80) NOT NULL DEFAULT '',
      sheet        MEDIUMTEXT  NOT NULL,
      updated_at   TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (character_id, asset_id),
      CONSTRAINT fk_sheetshadows_file FOREIGN KEY (character_id, asset_id) REFERENCES character_files (character_id, asset_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 052: macros: each person's chat lines behind a button, at each table.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_macros (
      macro_id    INT         NOT NULL AUTO_INCREMENT,
      session_id  CHAR(36)    NOT NULL,
      owner_key   VARCHAR(48) NOT NULL,
      name        VARCHAR(40) NOT NULL,
      icon        VARCHAR(16) NOT NULL DEFAULT '',
      color       CHAR(7)     NULL,
      macro_lines JSON        NOT NULL,
      sort_order  INT         NOT NULL DEFAULT 0,
      shared      TINYINT(1)  NOT NULL DEFAULT 0,
      created_at  TIMESTAMP   NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (macro_id),
      KEY idx_macros_owner (session_id, owner_key),
      CONSTRAINT fk_macros_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 053: macros shared with the table: the kinds of token each is offered to ("pc,npc"); NULL: every kind.
  await addColumnIfMissing("session_macros", "for_kinds", "VARCHAR(20) NULL AFTER shared");

  // 054: the shared macros each person keeps out of their own bar.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_macro_hidden (
      macro_id    INT         NOT NULL,
      person_key  VARCHAR(48) NOT NULL,
      PRIMARY KEY (macro_id, person_key),
      CONSTRAINT fk_macrohidden_macro FOREIGN KEY (macro_id) REFERENCES session_macros (macro_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 055: the last changes at each table, to undo or redo.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS session_logs (
      log_id      BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
      session_id  CHAR(36)     NOT NULL,
      who         VARCHAR(120) NOT NULL,
      kind        VARCHAR(10)  NOT NULL,
      done        TINYINT(1)   NOT NULL DEFAULT 1,
      message_id  BIGINT       NULL,
      entry_data  JSON         NOT NULL,
      created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_logs_session (session_id, log_id),
      CONSTRAINT fk_logs_session FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 056: which monster of a bestiary a character's file is, by name (NULL: the file is the sheet itself).
  await addColumnIfMissing("character_files", "part", "VARCHAR(80) NULL AFTER asset_id");

  // 057: a file removed from the library while something uses it is only hidden; a monster's permanent id; how much room sheets take.
  await addColumnIfMissing("user_assets", "hidden_at", "DATETIME NULL");
  await addColumnIfMissing("character_files", "part_id", "VARCHAR(40) NULL AFTER part");
  await addColumnIfMissing("character_sheet_values", "bytes", "INT UNSIGNED GENERATED ALWAYS AS (LENGTH(field_values)) STORED");
  await addColumnIfMissing("character_sheet_versions", "bytes", "INT UNSIGNED GENERATED ALWAYS AS (LENGTH(field_values)) STORED");
  await addColumnIfMissing("character_sheet_shadows", "bytes", "INT UNSIGNED GENERATED ALWAYS AS (LENGTH(sheet)) STORED");

  // 058: the game a character is of (a system file, or a table), and sheets copied into characters.
  if (!(await hasColumn("user_characters", "system_asset"))) await pool.query(`ALTER TABLE user_characters
    ADD COLUMN system_asset INT NULL, ADD COLUMN system_session CHAR(36) NULL,
    ADD CONSTRAINT fk_characters_system FOREIGN KEY (system_asset) REFERENCES user_assets (asset_id) ON DELETE SET NULL,
    ADD CONSTRAINT fk_characters_game FOREIGN KEY (system_session) REFERENCES sessions (session_id) ON DELETE SET NULL`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS asset_sheets (
      asset_id INT          NOT NULL,
      sheet    MEDIUMTEXT   NOT NULL,
      bytes    INT UNSIGNED GENERATED ALWAYS AS (LENGTH(sheet)) STORED,
      PRIMARY KEY (asset_id),
      CONSTRAINT fk_asset_sheets FOREIGN KEY (asset_id) REFERENCES user_assets (asset_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

  // 059: favourites (NULL: not chosen, so those on the player card), and when a character was last played (at first: its sheet last written in).
  await addColumnIfMissing("user_characters", "favorite", "TINYINT(1) NULL AFTER card_note");
  if (!(await hasColumn("user_characters", "played_at"))) {
    await pool.query("ALTER TABLE user_characters ADD COLUMN played_at DATETIME NULL AFTER favorite");
    await pool.query("UPDATE user_characters c SET c.played_at = (SELECT MAX(v.updated_at) FROM character_sheet_values v WHERE v.character_id = c.character_id)");
  }

  // 005: lets the daily chat cleanup find old messages without scanning the whole table.
  await addIndexIfMissing("session_messages", "idx_messages_created", "(created_at)");
}

/** Same idea for indexes. */
async function addIndexIfMissing(table: string, index: string, columns: string) {
  const [rows]: any = await pool.query(
    `SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, index]);
  if (!rows.length) await pool.query(`ALTER TABLE ${table} ADD INDEX ${index} ${columns}`);
}

async function hasColumn(table: string, column: string): Promise<boolean> {
  const [rows]: any = await pool.query(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column]);
  return rows.length > 0;
}

/** MySQL has no "ADD COLUMN IF NOT EXISTS", so look it up first. */
async function addColumnIfMissing(table: string, column: string, definition: string) {
  if (!(await hasColumn(table, column))) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/** The terms (termsOfService.txt, at the project's root) are the first ones, until the admin page changes them. */
async function firstTerms() {
  const [rows]: any = await pool.query("SELECT 1 FROM site_terms LIMIT 1");
  if (rows.length) return;
  const file = path.resolve(__dirname, "../../../termsOfService.txt");
  if (!fs.existsSync(file)) return;
  await pool.query("INSERT INTO site_terms (doc, body) VALUES ('terms', ?)", [fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim()]);
}

/** The privacy policy (Privacy.txt, at the project's root, plain text like the terms) is the first one, until the admin page
 *  changes it. An older first policy kept as HTML (from privacy.html, never edited) is replaced by the text. */
async function firstPrivacy() {
  const file = path.resolve(__dirname, "../../../Privacy.txt");
  if (!fs.existsSync(file)) return;
  const body = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim();
  const [rows]: any = await pool.query("SELECT terms_id AS id, body, created_by AS who FROM site_terms WHERE doc = 'privacy'");
  if (!rows.length) await pool.query("INSERT INTO site_terms (doc, body) VALUES ('privacy', ?)", [body]);
  else if (rows.length === 1 && rows[0].who == null && rows[0].body.trimStart().startsWith("<"))
    await pool.query("UPDATE site_terms SET body = ? WHERE terms_id = ?", [body, rows[0].id]);
}
