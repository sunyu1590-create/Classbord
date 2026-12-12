-- Display OS 远程控制台：终端屏幕快照的最新一帧（每个班级 + 终端只保留一行）。
CREATE TABLE IF NOT EXISTS `display_os_screen_frames` (
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `object_key` text NOT NULL DEFAULT '',
  `width` integer NOT NULL DEFAULT 0,
  `height` integer NOT NULL DEFAULT 0,
  `byte_count` integer NOT NULL DEFAULT 0,
  `captured_at` text NOT NULL,
  PRIMARY KEY (`class_id`,`terminal_id`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_screen_frames_object` ON `display_os_screen_frames` (`class_id`,`object_key`);
