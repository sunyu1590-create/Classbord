CREATE TABLE `display_os_automation_state` (
	`class_id` text NOT NULL DEFAULT 'default',
	`terminal_id` text NOT NULL,
	`revision` integer NOT NULL DEFAULT 0,
	`paused` integer NOT NULL DEFAULT 0 CHECK (`paused` IN (0,1)),
	`hold_until` text NOT NULL DEFAULT '',
	`updated_at` text NOT NULL,
	PRIMARY KEY (`class_id`,`terminal_id`)
);
--> statement-breakpoint
CREATE TABLE `display_os_automation_rules` (
	`class_id` text NOT NULL DEFAULT 'default',
	`terminal_id` text NOT NULL,
	`rule_id` text NOT NULL,
	`revision` integer NOT NULL DEFAULT 1,
	`enabled` integer NOT NULL DEFAULT 0 CHECK (`enabled` IN (0,1)),
	`rule_json` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY (`class_id`,`terminal_id`,`rule_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_display_os_automation_rules_terminal` ON `display_os_automation_rules` (`class_id`,`terminal_id`,`enabled`);
--> statement-breakpoint
CREATE TABLE `display_os_automation_runs` (
	`class_id` text NOT NULL DEFAULT 'default',
	`execution_id` text NOT NULL,
	`terminal_id` text NOT NULL,
	`rule_id` text NOT NULL,
	`rule_revision` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`scene_id` text NOT NULL,
	`status` text NOT NULL DEFAULT 'pending' CHECK (`status` IN ('pending','received','applied','failed','skipped','expired')),
	`detail` text NOT NULL DEFAULT '',
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`received_at` text NOT NULL DEFAULT '',
	`finished_at` text NOT NULL DEFAULT '',
	PRIMARY KEY (`class_id`,`execution_id`),
	UNIQUE (`class_id`,`terminal_id`,`idempotency_key`)
);
--> statement-breakpoint
CREATE INDEX `idx_display_os_automation_runs_delivery` ON `display_os_automation_runs` (`class_id`,`terminal_id`,`status`,`created_at`);
