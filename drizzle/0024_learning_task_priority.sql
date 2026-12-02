ALTER TABLE `learning_tasks` ADD COLUMN `priority` text NOT NULL DEFAULT 'normal' CHECK (`priority` IN ('normal','high','urgent'));
--> statement-breakpoint
ALTER TABLE `learning_tasks` ADD COLUMN `pinned` integer NOT NULL DEFAULT 0 CHECK (`pinned` IN (0,1));
--> statement-breakpoint
CREATE INDEX `idx_learning_tasks_class_priority_due` ON `learning_tasks` (`class_id`,`status`,`pinned`,`priority`,`due_date`);
