CREATE TABLE `class_schedule` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `weekday` integer NOT NULL CHECK (`weekday` BETWEEN 1 AND 7),
  `title` text NOT NULL,
  `start_time` text NOT NULL,
  `end_time` text NOT NULL,
  `notes` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_class_schedule_day_time` ON `class_schedule` (`weekday`,`start_time`);
--> statement-breakpoint
CREATE TABLE `learning_tasks` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `title` text NOT NULL,
  `content` text NOT NULL DEFAULT '',
  `due_date` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'open' CHECK (`status` IN ('open','done')),
  `show_on_display` integer NOT NULL DEFAULT 0 CHECK (`show_on_display` IN (0,1)),
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_learning_tasks_status_due` ON `learning_tasks` (`status`,`due_date`);
--> statement-breakpoint
CREATE TABLE `classroom_announcements` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `title` text NOT NULL DEFAULT '',
  `content` text NOT NULL,
  `status` text NOT NULL DEFAULT 'draft' CHECK (`status` IN ('draft','scheduled','published','expired')),
  `scheduled_at` text NOT NULL DEFAULT '',
  `expires_at` text NOT NULL DEFAULT '',
  `published_at` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_announcements_active` ON `classroom_announcements` (`status`,`scheduled_at`,`expires_at`);
