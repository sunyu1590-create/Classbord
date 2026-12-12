-- 0028/0029 建表后的补充索引：加速展示机状态轮询与过期执行记录清理。
CREATE INDEX IF NOT EXISTS `idx_display_os_systems_desired` ON `display_os_systems` (`class_id`,`desired_system`,`updated_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_frames_captured` ON `display_os_screen_frames` (`class_id`,`captured_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_runs_expiry` ON `display_os_automation_runs` (`class_id`,`expires_at`);
