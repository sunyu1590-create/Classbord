ALTER TABLE `device_pairing_codes` ADD COLUMN `class_id` text;
--> statement-breakpoint
ALTER TABLE `device_pairing_codes` ADD COLUMN `credential_hash` text;
--> statement-breakpoint
ALTER TABLE `device_pairing_codes` ADD COLUMN `pairing_id` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_device_pairing_id` ON `device_pairing_codes` (`pairing_id`) WHERE `pairing_id` IS NOT NULL;
--> statement-breakpoint
ALTER TABLE `display_terminals` RENAME TO `display_terminals_legacy`;
--> statement-breakpoint
CREATE TABLE `display_terminals` (
  `terminal_id` text NOT NULL,
  `terminal_kind` text NOT NULL DEFAULT 'screen' CHECK (`terminal_kind` IN ('screen','preview')),
  `last_seen` text NOT NULL,
  `entry_id` integer,
  `current_page` integer NOT NULL DEFAULT 1,
  `mode` text NOT NULL DEFAULT 'standard',
  `config_revision` integer NOT NULL DEFAULT 1,
  `control_revision` integer NOT NULL DEFAULT 1,
  `terminal_name` text NOT NULL DEFAULT '教室大屏',
  `first_seen` text NOT NULL DEFAULT '',
  `resolution` text NOT NULL DEFAULT '',
  `user_agent` text NOT NULL DEFAULT '',
  `applied_config_revision` integer NOT NULL DEFAULT 0,
  `applied_control_revision` integer NOT NULL DEFAULT 0,
  `uptime_seconds` integer NOT NULL DEFAULT 0,
  `latency_ms` integer,
  `class_id` text NOT NULL DEFAULT 'default',
  PRIMARY KEY (`class_id`,`terminal_id`)
);
--> statement-breakpoint
INSERT INTO `display_terminals` SELECT `terminal_id`,`terminal_kind`,`last_seen`,`entry_id`,`current_page`,`mode`,`config_revision`,`control_revision`,`terminal_name`,`first_seen`,`resolution`,`user_agent`,`applied_config_revision`,`applied_control_revision`,`uptime_seconds`,`latency_ms`,`class_id` FROM `display_terminals_legacy`;
--> statement-breakpoint
DROP TABLE `display_terminals_legacy`;
--> statement-breakpoint
CREATE INDEX `idx_display_terminals_class_seen` ON `display_terminals` (`class_id`,`last_seen` DESC);
