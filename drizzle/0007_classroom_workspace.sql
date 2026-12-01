CREATE TABLE `class_schedule_specials` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `schedule_date` text NOT NULL,
  `action` text NOT NULL CHECK (`action` IN ('add','cancel')),
  `course_id` integer NOT NULL DEFAULT 0,
  `title` text NOT NULL DEFAULT '',
  `start_time` text NOT NULL DEFAULT '',
  `end_time` text NOT NULL DEFAULT '',
  `notes` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_class_schedule_specials_date` ON `class_schedule_specials` (`schedule_date`,`action`);
--> statement-breakpoint
CREATE TABLE `display_plans` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL,
  `weekdays_json` text NOT NULL DEFAULT '[]',
  `plan_date` text NOT NULL DEFAULT '',
  `start_time` text NOT NULL,
  `end_time` text NOT NULL,
  `priority` integer NOT NULL DEFAULT 0,
  `enabled` integer NOT NULL DEFAULT 1 CHECK (`enabled` IN (0,1)),
  `settings_json` text NOT NULL DEFAULT '{}',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL,
  CHECK (`start_time` < `end_time`)
);
--> statement-breakpoint
CREATE INDEX `idx_display_plans_enabled` ON `display_plans` (`enabled`,`priority`,`start_time`);
--> statement-breakpoint
CREATE TABLE `display_scenarios` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL,
  `icon` text NOT NULL DEFAULT 'monitor-play',
  `settings_json` text NOT NULL DEFAULT '{}',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workspace_preferences` (
  `id` integer PRIMARY KEY NOT NULL CHECK (`id` = 1),
  `quick_tools_json` text NOT NULL DEFAULT '[]',
  `recent_items_json` text NOT NULL DEFAULT '[]',
  `search_history_json` text NOT NULL DEFAULT '[]',
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `information_layouts` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL,
  `preset` text NOT NULL DEFAULT 'custom',
  `widgets_json` text NOT NULL DEFAULT '[]',
  `active` integer NOT NULL DEFAULT 0 CHECK (`active` IN (0,1)),
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `whiteboard_state` (
  `id` integer PRIMARY KEY NOT NULL CHECK (`id` = 1),
  `document_json` text NOT NULL DEFAULT '{"strokes":[],"redo":[]}',
  `revision` integer NOT NULL DEFAULT 0,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
INSERT OR IGNORE INTO `workspace_preferences` (`id`,`quick_tools_json`,`recent_items_json`,`search_history_json`,`updated_at`) VALUES (1,'["courses","timers","announcements","whiteboard","media","tasks","layouts","plans"]','[]','[]','');
--> statement-breakpoint
INSERT OR IGNORE INTO `whiteboard_state` (`id`,`document_json`,`revision`,`updated_at`) VALUES (1,'{"strokes":[],"redo":[]}',0,'');
--> statement-breakpoint
CREATE TABLE `media_assets` (
  `id` text PRIMARY KEY NOT NULL,
  `kind` text NOT NULL CHECK (`kind` IN ('image','video','pdf')),
  `filename` text NOT NULL,
  `content_type` text NOT NULL,
  `bytes` integer NOT NULL CHECK (`bytes` > 0),
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `display_media_queue` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `media_id` text NOT NULL,
  `position` integer NOT NULL,
  `duration_seconds` integer NOT NULL DEFAULT 12 CHECK (`duration_seconds` BETWEEN 3 AND 3600),
  `fit` text NOT NULL DEFAULT 'contain' CHECK (`fit` IN ('contain','cover')),
  FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `idx_display_media_position` ON `display_media_queue` (`position`);
--> statement-breakpoint
CREATE TABLE `whiteboard_snapshots` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `title` text NOT NULL,
  `document_json` text NOT NULL,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_whiteboard_snapshots_created` ON `whiteboard_snapshots` (`created_at` DESC,`id` DESC);
