CREATE TABLE `admin_security_settings` (
  `id` integer PRIMARY KEY CHECK (`id` = 1),
  `login_enabled` integer NOT NULL DEFAULT 1 CHECK (`login_enabled` IN (0, 1)),
  `password_hash` text NOT NULL DEFAULT '',
  `updated_at` text NOT NULL DEFAULT ''
);
--> statement-breakpoint
INSERT OR IGNORE INTO `admin_security_settings` (`id`, `login_enabled`, `password_hash`, `updated_at`) VALUES (1, 1, '', '');
