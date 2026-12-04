-- Display OS phase 3 completion: durable scheduler watermark, action snapshots and cancellable runs.
ALTER TABLE `display_os_automation_state` ADD COLUMN `last_evaluated_at` text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE `display_os_automation_runs_v3` (
	`class_id` text NOT NULL DEFAULT 'default',
	`execution_id` text NOT NULL,
	`terminal_id` text NOT NULL,
	`rule_id` text NOT NULL,
	`rule_revision` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`scene_id` text NOT NULL,
	`status` text NOT NULL DEFAULT 'pending' CHECK (`status` IN ('pending','received','applied','failed','skipped','expired','cancelled')),
	`detail` text NOT NULL DEFAULT '',
	`actions_json` text NOT NULL DEFAULT '[]',
	`trigger_type` text NOT NULL DEFAULT '',
	`priority` integer NOT NULL DEFAULT 5,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`received_at` text NOT NULL DEFAULT '',
	`finished_at` text NOT NULL DEFAULT '',
	PRIMARY KEY (`class_id`,`execution_id`),
	UNIQUE (`class_id`,`terminal_id`,`idempotency_key`)
);
--> statement-breakpoint
INSERT INTO `display_os_automation_runs_v3` (
	class_id,execution_id,terminal_id,rule_id,rule_revision,idempotency_key,scene_id,status,detail,actions_json,trigger_type,priority,created_at,expires_at,received_at,finished_at
)
SELECT class_id,execution_id,terminal_id,rule_id,rule_revision,idempotency_key,scene_id,status,detail,'[]','',5,created_at,expires_at,received_at,finished_at
FROM `display_os_automation_runs`;
--> statement-breakpoint
DROP TABLE `display_os_automation_runs`;
--> statement-breakpoint
ALTER TABLE `display_os_automation_runs_v3` RENAME TO `display_os_automation_runs`;
--> statement-breakpoint
CREATE INDEX `idx_display_os_automation_runs_delivery` ON `display_os_automation_runs` (`class_id`,`terminal_id`,`status`,`created_at`);
