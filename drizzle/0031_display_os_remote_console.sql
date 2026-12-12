-- 远程控制台查询路径的索引补充：按更新时间列出终端配置、按快照对象反查终端。
CREATE INDEX IF NOT EXISTS `idx_display_os_configs_updated` ON `display_os_configs` (`class_id`,`updated_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_display_os_frames_object` ON `display_os_screen_frames` (`class_id`,`object_key`);
