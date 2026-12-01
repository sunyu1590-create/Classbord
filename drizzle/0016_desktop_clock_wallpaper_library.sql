CREATE TABLE `desktop_clock_wallpapers` (
  `id` text NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  `name` text NOT NULL,
  `created_at` text NOT NULL,
  PRIMARY KEY(`class_id`,`id`),
  FOREIGN KEY (`id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE INDEX `idx_desktop_clock_wallpapers_class` ON `desktop_clock_wallpapers` (`class_id`,`created_at`,`id`);
UPDATE `workspace_preferences` SET `recent_items_json`='[]' WHERE `recent_items_json`<>'[]';
