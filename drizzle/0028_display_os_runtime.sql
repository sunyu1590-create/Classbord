CREATE TABLE IF NOT EXISTS `display_os_configs` (
  `class_id` text NOT NULL DEFAULT 'default',
  `scope_key` text NOT NULL,
  `schema_version` integer NOT NULL DEFAULT 1,
  `revision` integer NOT NULL DEFAULT 1,
  `config_json` text NOT NULL DEFAULT '{}',
  `updated_at` text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (`class_id`,`scope_key`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_configs_scope` ON `display_os_configs` (`class_id`,`scope_key`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `display_os_systems` (
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `active_system` text NOT NULL DEFAULT 'classic',
  `desired_system` text NOT NULL DEFAULT 'classic',
  `system_revision` integer NOT NULL DEFAULT 0,
  `applied_config_revision` integer NOT NULL DEFAULT 0,
  `last_error` text NOT NULL DEFAULT '',
  `updated_at` text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (`class_id`,`terminal_id`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_systems_active` ON `display_os_systems` (`class_id`,`active_system`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `display_os_screen_frames` (
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `object_key` text NOT NULL DEFAULT '',
  `width` integer NOT NULL DEFAULT 0,
  `height` integer NOT NULL DEFAULT 0,
  `byte_count` integer NOT NULL DEFAULT 0,
  `captured_at` text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (`class_id`,`terminal_id`)
);
