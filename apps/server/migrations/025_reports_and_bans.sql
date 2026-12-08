-- 025_reports_and_bans.sql
-- Reporting assets, the admin page (reviewing reports, taking assets down, banning by email) and the newsletter.
--
-- users.is_admin:       may open admin.html; set by hand, never from the app (see README, "Making someone an admin")
-- users.banned_at:      when the account was banned; it can't log in, and what it shares is hidden from everyone
-- users.newsletter:     wants the news by email (profile → Account); off unless they turn it on
-- user_assets.taken_down_at / takedown_reason: an admin took it down; nobody sees it, and its owner can't remove it
--                       (the record stays as evidence)
-- asset_reports:        one row per person reporting an asset. What the asset was (title, link, owner and the owner's email)
--                       is copied in, so the report still says it after the asset or account is gone.
--                       ncmec_report_id: the CyberTipline report it was sent in, if any
-- banned_emails:        emails that can't log in or make an account again
-- admin_actions:        everything done on the admin page, by whom
--
-- The server also runs this automatically on startup (apps/server/src/schema.ts).

ALTER TABLE users
  ADD COLUMN is_admin   TINYINT(1) NOT NULL DEFAULT 0 AFTER logins_ended,
  ADD COLUMN banned_at  DATETIME   NULL               AFTER is_admin,
  ADD COLUMN newsletter TINYINT(1) NOT NULL DEFAULT 0 AFTER banned_at;

ALTER TABLE user_assets
  ADD COLUMN taken_down_at   DATETIME     NULL,
  ADD COLUMN takedown_reason VARCHAR(500) NULL;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS banned_emails (
  email      VARCHAR(255) NOT NULL,
  reason     VARCHAR(500) NOT NULL DEFAULT '',
  banned_by  INT          NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS admin_actions (
  action_id  INT          NOT NULL AUTO_INCREMENT,
  admin_id   INT          NULL,
  action     VARCHAR(30)  NOT NULL,
  target     VARCHAR(255) NOT NULL,
  note       VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (action_id),
  KEY idx_actions_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
