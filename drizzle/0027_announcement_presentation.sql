ALTER TABLE `classroom_announcements` ADD COLUMN `category` text NOT NULL DEFAULT 'daily' CHECK (`category` IN ('daily','important','exam','schedule','event','urgent'));
--> statement-breakpoint
ALTER TABLE `classroom_announcements` ADD COLUMN `priority` text NOT NULL DEFAULT 'normal' CHECK (`priority` IN ('normal','important','urgent'));
--> statement-breakpoint
ALTER TABLE `classroom_announcements` ADD COLUMN `display_style` text NOT NULL DEFAULT 'legacy' CHECK (`display_style` IN ('legacy','banner','fullscreen','ticker','widget','admin_only'));
--> statement-breakpoint
CREATE INDEX `idx_announcements_presentation` ON `classroom_announcements` (`class_id`,`status`,`priority`,`pinned`,`scheduled_at`,`expires_at`);
