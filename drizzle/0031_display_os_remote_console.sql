CREATE TABLE `display_os_screen_frames` (
	`class_id` text NOT NULL DEFAULT 'default',
	`terminal_id` text NOT NULL,
	`object_key` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`byte_count` integer NOT NULL,
	`captured_at` text NOT NULL,
	PRIMARY KEY (`class_id`,`terminal_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_display_os_screen_frames_captured` ON `display_os_screen_frames` (`class_id`,`captured_at`);
