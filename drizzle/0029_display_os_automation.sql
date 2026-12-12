CREATE TABLE IF NOT EXISTS `display_os_automation_rules` (
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `rule_id` text NOT NULL,
  `revision` integer NOT NULL DEFAULT 0,
  `enabled` integer NOT NULL DEFAULT 1,
  `rule_json` text NOT NULL DEFAULT '{}',
  `updated_at` text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (`class_id`,`terminal_id`,`rule_id`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_rules_terminal` ON `display_os_automation_rules` (`class_id`,`terminal_id`,`updated_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `display_os_automation_state` (
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `revision` integer NOT NULL DEFAULT 0,
  `paused` integer NOT NULL DEFAULT 0,
  `hold_until` text,
  `last_evaluated_at` text,
  `updated_at` text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (`class_id`,`terminal_id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `display_os_automation_runs` (
  `execution_id` text PRIMARY KEY NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `rule_id` text NOT NULL DEFAULT '',
  `rule_revision` integer NOT NULL DEFAULT 0,
  `idempotency_key` text NOT NULL,
  `scene_id` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'pending',
  `detail` text NOT NULL DEFAULT '',
  `actions_json` text NOT NULL DEFAULT '[]',
  `trigger_type` text NOT NULL DEFAULT 'schedule',
  `priority` integer NOT NULL DEFAULT 0,
  `created_at` text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  `expires_at` text,
  `received_at` text,
  `finished_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_display_os_runs_idempotency` ON `display_os_automation_runs` (`class_id`,`terminal_id`,`idempotency_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_runs_recent` ON `display_os_automation_runs` (`class_id`,`terminal_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_runs_trigger` ON `display_os_automation_runs` (`class_id`,`terminal_id`,`trigger_type`,`created_at`);
