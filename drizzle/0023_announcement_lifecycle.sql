ALTER TABLE `classroom_announcements` ADD COLUMN `paused_at` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `classroom_announcements` ADD COLUMN `paused_remaining_seconds` integer NOT NULL DEFAULT -1 CHECK (`paused_remaining_seconds` BETWEEN -1 AND 86400);
--> statement-breakpoint
ALTER TABLE `classroom_announcements` ADD COLUMN `deleted_at` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `classroom_announcements` ADD COLUMN `publication_id` text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE INDEX `idx_announcements_lifecycle` ON `classroom_announcements` (`deleted_at`,`paused_at`,`status`,`scheduled_at`,`expires_at`);
