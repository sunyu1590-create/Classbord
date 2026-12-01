CREATE TABLE `classes` (
  `class_id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `class_code` text NOT NULL DEFAULT '',
  `notes` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'active' CHECK (`status` IN ('active','archived')),
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE UNIQUE INDEX `idx_classes_code` ON `classes` (upper(`class_code`)) WHERE `class_code` <> '';
INSERT OR IGNORE INTO `classes` (`class_id`,`name`,`class_code`,`notes`,`status`,`created_at`,`updated_at`)
VALUES ('default','默认班级','DEFAULT','由单班级版本自动迁入。','active',datetime('now'),datetime('now'));

ALTER TABLE `admin_sessions` ADD COLUMN `active_class_id` text NOT NULL DEFAULT 'default';

CREATE TABLE `class_members` (
  `class_id` text NOT NULL REFERENCES `classes`(`class_id`) ON DELETE CASCADE,
  `member_id` text NOT NULL,
  `role` text NOT NULL DEFAULT 'class_admin' CHECK (`role` IN ('system_admin','class_admin','teacher','viewer')),
  `created_at` text NOT NULL,
  PRIMARY KEY (`class_id`,`member_id`)
);
CREATE TABLE `class_devices` (
  `terminal_id` text PRIMARY KEY NOT NULL,
  `class_id` text NOT NULL REFERENCES `classes`(`class_id`) ON DELETE RESTRICT,
  `terminal_name` text NOT NULL DEFAULT '教室大屏',
  `credential_hash` text,
  `status` text NOT NULL DEFAULT 'bound' CHECK (`status` IN ('bound','unbound')),
  `first_seen` text NOT NULL DEFAULT '',
  `last_seen` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE INDEX `idx_class_devices_class` ON `class_devices` (`class_id`,`status`,`terminal_id`);
CREATE TABLE `device_pairing_codes` (
  `code_hash` text PRIMARY KEY NOT NULL,
  `terminal_id` text NOT NULL,
  `terminal_name` text NOT NULL DEFAULT '教室大屏',
  `expires_at` text NOT NULL,
  `attempts` integer NOT NULL DEFAULT 0 CHECK (`attempts` BETWEEN 0 AND 10),
  `consumed_at` text,
  `created_at` text NOT NULL
);
CREATE INDEX `idx_device_pairing_expiry` ON `device_pairing_codes` (`expires_at`);
CREATE TABLE `class_wallpapers` (
  `class_id` text PRIMARY KEY NOT NULL REFERENCES `classes`(`class_id`) ON DELETE CASCADE,
  `wallpaper_id` text NOT NULL DEFAULT 'built-in:default',
  `settings_json` text NOT NULL DEFAULT '{}',
  `updated_at` text NOT NULL
);
CREATE TABLE `device_wallpaper_overrides` (
  `terminal_id` text PRIMARY KEY NOT NULL REFERENCES `class_devices`(`terminal_id`) ON DELETE CASCADE,
  `class_id` text NOT NULL REFERENCES `classes`(`class_id`) ON DELETE CASCADE,
  `wallpaper_id` text NOT NULL,
  `settings_json` text NOT NULL DEFAULT '{}',
  `updated_at` text NOT NULL
);
CREATE TABLE `class_backup_records` (
  `backup_id` text PRIMARY KEY NOT NULL,
  `class_id` text NOT NULL REFERENCES `classes`(`class_id`) ON DELETE CASCADE,
  `filename` text NOT NULL,
  `kind` text NOT NULL CHECK (`kind` IN ('manual','pre-restore','scheduled')),
  `bytes` integer NOT NULL DEFAULT 0 CHECK (`bytes` >= 0),
  `status` text NOT NULL CHECK (`status` IN ('complete','failed')),
  `error` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL
);

ALTER TABLE `knowledge_entries` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `knowledge_versions` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `knowledge_drafts` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `scheduled_entries` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `system_logs` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_queue` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_state` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_terminals` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_commands` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `class_schedule` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `learning_tasks` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `classroom_announcements` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `class_schedule_specials` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_plans` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_scenarios` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `workspace_preferences` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `information_layouts` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `whiteboard_state` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `media_assets` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_media_queue` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `whiteboard_snapshots` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_config_presets` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';
ALTER TABLE `display_config_history` ADD COLUMN `class_id` text NOT NULL DEFAULT 'default';

DROP INDEX IF EXISTS `knowledge_drafts_date_unique`;
CREATE UNIQUE INDEX IF NOT EXISTS `idx_knowledge_drafts_class_date` ON `knowledge_drafts` (`class_id`,`date`);

INSERT OR IGNORE INTO `class_devices` (`terminal_id`,`class_id`,`terminal_name`,`first_seen`,`last_seen`,`created_at`,`updated_at`)
SELECT `terminal_id`,'default',COALESCE(`terminal_name`,'教室大屏'),COALESCE(`first_seen`,''),`last_seen`,datetime('now'),datetime('now') FROM `display_terminals`;
INSERT OR IGNORE INTO `class_wallpapers` (`class_id`,`wallpaper_id`,`settings_json`,`updated_at`) VALUES ('default','built-in:default','{}',datetime('now'));

ALTER TABLE `display_state` RENAME TO `display_state_legacy`;
CREATE TABLE `display_state` (
  `id` integer NOT NULL CHECK (`id` = 1),
  `settings` text NOT NULL,
  `config_revision` integer NOT NULL DEFAULT 1,
  `control_source` text NOT NULL DEFAULT 'history' CHECK (`control_source` IN ('history','queue')),
  `current_entry_id` integer,
  `current_page` integer NOT NULL DEFAULT 1 CHECK (`current_page` >= 1),
  `control_revision` integer NOT NULL DEFAULT 1,
  `updated_at` text NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  PRIMARY KEY (`class_id`,`id`)
);
INSERT INTO `display_state` SELECT `id`,`settings`,`config_revision`,`control_source`,`current_entry_id`,`current_page`,`control_revision`,`updated_at`,`class_id` FROM `display_state_legacy`;
DROP TABLE `display_state_legacy`;

ALTER TABLE `workspace_preferences` RENAME TO `workspace_preferences_legacy`;
CREATE TABLE `workspace_preferences` (
  `id` integer NOT NULL CHECK (`id` = 1),
  `quick_tools_json` text NOT NULL DEFAULT '[]',
  `recent_items_json` text NOT NULL DEFAULT '[]',
  `search_history_json` text NOT NULL DEFAULT '[]',
  `updated_at` text NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  PRIMARY KEY (`class_id`,`id`)
);
INSERT INTO `workspace_preferences` SELECT `id`,`quick_tools_json`,`recent_items_json`,`search_history_json`,`updated_at`,`class_id` FROM `workspace_preferences_legacy`;
DROP TABLE `workspace_preferences_legacy`;

ALTER TABLE `whiteboard_state` RENAME TO `whiteboard_state_legacy`;
CREATE TABLE `whiteboard_state` (
  `id` integer NOT NULL CHECK (`id` = 1),
  `document_json` text NOT NULL DEFAULT '{"strokes":[],"redo":[]}',
  `revision` integer NOT NULL DEFAULT 0,
  `updated_at` text NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  PRIMARY KEY (`class_id`,`id`)
);
INSERT INTO `whiteboard_state` SELECT `id`,`document_json`,`revision`,`updated_at`,`class_id` FROM `whiteboard_state_legacy`;
DROP TABLE `whiteboard_state_legacy`;

CREATE UNIQUE INDEX `idx_display_config_presets_class_name` ON `display_config_presets` (`class_id`,`name`);
