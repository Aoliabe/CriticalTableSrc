-- 000_base_schema.sql
-- The tables that existed before 001, copied from the development database's definitions on 2026-11-23
-- (structure only, no rows). Nothing here is new: it makes an empty database usable, for a new machine,
-- for production, and for the automatic tests. Run it first, then 001 and up.
--
-- Unlike 001-008, the server does NOT run this on startup. IF NOT EXISTS: running it twice is harmless.
-- Copied as they are, oddities included: `users` has each unique key twice, and in `grid_settings`
-- session_id also points at scenes.scene_id (023 replaces it).

CREATE TABLE IF NOT EXISTS `users` (
  `user_id` int NOT NULL AUTO_INCREMENT,
  `google_id` varchar(255) DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  `password` varchar(255) NOT NULL,
  `display_name` varchar(100) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `google_id` (`google_id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `email_2` (`email`),
  UNIQUE KEY `display_name` (`display_name`),
  UNIQUE KEY `unique_display_name` (`display_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_assets` (
  `asset_id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `provider` varchar(50) NOT NULL,
  `link` varchar(512) NOT NULL,
  `file_type` enum('image','video','pdf','other') NOT NULL,
  `share_rule` enum('all','friends','private') DEFAULT 'private',
  `title` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `is_user_token` tinyint NOT NULL,
  `file_extension` varchar(45) NOT NULL,
  `token_scale` float NOT NULL DEFAULT '1',
  `token_x` float NOT NULL DEFAULT '0',
  `token_y` float NOT NULL DEFAULT '0',
  PRIMARY KEY (`asset_id`),
  UNIQUE KEY `unique_asset` (`user_id`,`provider`,`link`),
  CONSTRAINT `user_assets_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `sessions` (
  `session_id` char(36) NOT NULL,
  `name` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `user_id` int DEFAULT NULL,
  `system_id` varchar(45) DEFAULT 'generic',
  `description` text,
  `max_players` int DEFAULT '5',
  `max_expectators` int DEFAULT '0',
  `recruitment_type` enum('invite','guild','community') DEFAULT 'invite',
  `scheduled_at` datetime DEFAULT NULL,
  `active_scene_id` int DEFAULT NULL,
  PRIMARY KEY (`session_id`),
  KEY `fk_user` (`user_id`),
  CONSTRAINT `fk_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `scenes` (
  `scene_id` char(36) NOT NULL,
  `session_id` char(36) NOT NULL,
  `name` varchar(255) NOT NULL,
  `asset_id` int DEFAULT NULL,
  `order_index` int DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`scene_id`),
  KEY `session_id` (`session_id`),
  KEY `scenes_ibfk_2` (`asset_id`),
  CONSTRAINT `scenes_ibfk_1` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`) ON DELETE CASCADE,
  CONSTRAINT `scenes_ibfk_2` FOREIGN KEY (`asset_id`) REFERENCES `user_assets` (`asset_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `friends` (
  `user_id` int NOT NULL,
  `friend_id` int NOT NULL,
  `status` enum('pending','accepted','canceled') DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`,`friend_id`),
  KEY `friend_id` (`friend_id`),
  CONSTRAINT `friends_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE,
  CONSTRAINT `friends_ibfk_2` FOREIGN KEY (`friend_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `password_resets` (
  `reset_id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `token_hash` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`reset_id`),
  UNIQUE KEY `uq_reset_token` (`token_hash`),
  KEY `fk_reset_user` (`user_id`),
  CONSTRAINT `fk_reset_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_authorizations` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `provider` varchar(20) NOT NULL,
  `access_token` text NOT NULL,
  `refresh_token` text,
  `expires_at` timestamp NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `id` (`id`),
  UNIQUE KEY `idx_user_provider` (`user_id`,`provider`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `session_invites` (
  `invite_id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `session_id` char(36) NOT NULL,
  `role` enum('owner','admin','master','player','spectator') NOT NULL,
  `status` enum('pending','canceled','accepted','banned') NOT NULL DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`invite_id`),
  UNIQUE KEY `unique_invite` (`user_id`,`session_id`),
  UNIQUE KEY `uq_session_user` (`session_id`,`user_id`),
  CONSTRAINT `fk_session_invites_session` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_session_invites_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `session_join_requests` (
  `request_id` char(36) NOT NULL,
  `session_id` char(36) NOT NULL,
  `user_id` int DEFAULT NULL,
  `guest_name` varchar(30) DEFAULT NULL,
  `status` enum('pending','approved','denied') NOT NULL DEFAULT 'pending',
  `role` enum('admin','master','player','spectator') DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`request_id`),
  UNIQUE KEY `uq_req_user` (`session_id`,`user_id`),
  KEY `fk_req_user` (`user_id`),
  CONSTRAINT `fk_req_session` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_req_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `session_chat_log` (
  `id` int NOT NULL AUTO_INCREMENT,
  `session_id` char(36) NOT NULL,
  `user_id` int DEFAULT NULL,
  `type` enum('text','roll','emote','system') DEFAULT 'text',
  `content` json NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `session_id` (`session_id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `session_chat_log_ibfk_1` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`) ON DELETE CASCADE,
  CONSTRAINT `session_chat_log_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `grid_settings` (
  `asset_id` int NOT NULL,
  `session_id` char(36) NOT NULL,
  `scene_id` char(36) DEFAULT NULL,
  `asset_type` enum('token','map') DEFAULT NULL,
  `cell_width` int DEFAULT NULL,
  `cell_height` int DEFAULT NULL,
  `grid_color` varchar(10) DEFAULT NULL,
  `grid_transparency` int DEFAULT NULL,
  `grid_type` enum('orthogonal','isometric','hexagonal') DEFAULT NULL,
  `show_grid` tinyint(1) DEFAULT NULL,
  `x_offset` int DEFAULT NULL,
  `y_offset` int DEFAULT NULL,
  PRIMARY KEY (`asset_id`,`session_id`),
  KEY `fk_grid_scene` (`scene_id`),
  KEY `grid_settings_ibfk_3` (`session_id`),
  CONSTRAINT `grid_settings_ibfk_1` FOREIGN KEY (`session_id`) REFERENCES `sessions` (`session_id`),
  CONSTRAINT `grid_settings_ibfk_3` FOREIGN KEY (`session_id`) REFERENCES `scenes` (`scene_id`),
  CONSTRAINT `grid_setttings_ibfk_2` FOREIGN KEY (`asset_id`) REFERENCES `user_assets` (`asset_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `scene_tokens` (
  `token_id` int NOT NULL AUTO_INCREMENT,
  `scene_id` char(36) DEFAULT NULL,
  `asset_id` int NOT NULL,
  `owner_id` int DEFAULT NULL,
  `x_pos` decimal(10,2) DEFAULT '0.00',
  `y_pos` decimal(10,2) DEFAULT '0.00',
  `rotation` int DEFAULT '0',
  `size_multiplier` decimal(5,2) DEFAULT '1.00',
  `is_visible` tinyint(1) DEFAULT '1',
  `label` varchar(100) DEFAULT NULL,
  `z_index` int DEFAULT '0',
  `locked` tinyint(1) DEFAULT '0',
  `metadata` json DEFAULT NULL,
  PRIMARY KEY (`token_id`),
  KEY `asset_id` (`asset_id`),
  KEY `owner_id` (`owner_id`),
  KEY `scene_tokens_ibfk_1_idx` (`scene_id`),
  CONSTRAINT `scene_tokens_ibfk_1` FOREIGN KEY (`scene_id`) REFERENCES `scenes` (`scene_id`),
  CONSTRAINT `scene_tokens_ibfk_2` FOREIGN KEY (`asset_id`) REFERENCES `user_assets` (`asset_id`) ON DELETE CASCADE,
  CONSTRAINT `scene_tokens_ibfk_3` FOREIGN KEY (`owner_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
