-- Display OS has independent, class- and terminal-scoped configuration and runtime selection.
-- Existing Classic OS settings are intentionally not migrated or overwritten.
CREATE TABLE `display_os_configs` (
  `class_id` text NOT NULL DEFAULT 'default',
  `scope_key` text NOT NULL,
  `schema_version` integer NOT NULL DEFAULT 1,
  `revision` integer NOT NULL DEFAULT 1,
  `config_json` text NOT NULL DEFAULT '{}',
  `updated_at` text NOT NULL,
  PRIMARY KEY (`class_id`,`scope_key`)
);
--> statement-breakpoint
CREATE TABLE `display_os_systems` (
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `active_system` text NOT NULL DEFAULT 'classic' CHECK (`active_system` IN ('classic','display-os')),
  `desired_system` text NOT NULL DEFAULT 'classic' CHECK (`desired_system` IN ('classic','display-os')),
  `system_revision` integer NOT NULL DEFAULT 0,
  `applied_config_revision` integer NOT NULL DEFAULT 0,
  `last_error` text NOT NULL DEFAULT '',
  `updated_at` text NOT NULL,
  PRIMARY KEY (`class_id`,`terminal_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_display_os_systems_terminal` ON `display_os_systems` (`terminal_id`);
