ALTER TABLE `learning_tasks` ADD COLUMN `repeat_rule` text NOT NULL DEFAULT 'none' CHECK (`repeat_rule` IN ('none','daily','weekdays','weekly'));
--> statement-breakpoint
ALTER TABLE `learning_tasks` ADD COLUMN `recurrence_series_id` text;
--> statement-breakpoint
ALTER TABLE `learning_tasks` ADD COLUMN `subject_id` text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_learning_tasks_recurrence_occurrence` ON `learning_tasks` (`class_id`,`recurrence_series_id`,`due_date`);
--> statement-breakpoint
CREATE INDEX `idx_learning_tasks_class_subject` ON `learning_tasks` (`class_id`,`subject_id`,`status`);
