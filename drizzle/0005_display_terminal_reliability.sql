ALTER TABLE `display_terminals` ADD COLUMN `terminal_name` text NOT NULL DEFAULT '教室大屏';
--> statement-breakpoint
ALTER TABLE `display_terminals` ADD COLUMN `first_seen` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `display_terminals` ADD COLUMN `resolution` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `display_terminals` ADD COLUMN `user_agent` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `display_terminals` ADD COLUMN `applied_config_revision` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `display_terminals` ADD COLUMN `applied_control_revision` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `display_terminals` ADD COLUMN `uptime_seconds` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `display_terminals` ADD COLUMN `latency_ms` integer;
--> statement-breakpoint
CREATE TABLE `display_commands` (
  `command_id` text PRIMARY KEY NOT NULL,
  `command_type` text NOT NULL CHECK (`command_type` IN ('settings','control','countdown')),
  `revision` integer NOT NULL,
  `target_terminal_id` text,
  `payload` text NOT NULL DEFAULT '{}',
  `status` text NOT NULL DEFAULT 'pending' CHECK (`status` IN ('pending','received','applied','failed','expired')),
  `created_at` text NOT NULL,
  `received_at` text,
  `applied_at` text,
  `error` text
);
--> statement-breakpoint
CREATE INDEX `idx_display_commands_status_created` ON `display_commands` (`status`,`created_at` DESC);
--> statement-breakpoint
CREATE INDEX `idx_display_commands_target_created` ON `display_commands` (`target_terminal_id`,`created_at` DESC);
