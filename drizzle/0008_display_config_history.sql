CREATE TABLE `display_config_presets` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL UNIQUE,
  `settings_json` text NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `display_config_history` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `actor_sid` text NOT NULL,
  `action` text NOT NULL CHECK (`action` IN ('settings','preset')),
  `from_settings_json` text NOT NULL,
  `to_settings_json` text NOT NULL,
  `is_undone` integer NOT NULL DEFAULT 0 CHECK (`is_undone` IN (0,1)),
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_display_config_history_actor` ON `display_config_history` (`actor_sid`,`id` DESC);
