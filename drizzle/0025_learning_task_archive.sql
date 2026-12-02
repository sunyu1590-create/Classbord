ALTER TABLE `learning_tasks` ADD COLUMN `archived_at` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `learning_tasks` ADD COLUMN `deleted_at` text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE INDEX `idx_learning_tasks_lifecycle` ON `learning_tasks` (`class_id`,`deleted_at`,`archived_at`,`status`,`due_date`);
