ALTER TABLE `classroom_announcements` ADD COLUMN `pinned` integer NOT NULL DEFAULT 0 CHECK (`pinned` IN (0,1));
ALTER TABLE `classroom_announcements` ADD COLUMN `display_duration_seconds` integer NOT NULL DEFAULT 0 CHECK (`display_duration_seconds` BETWEEN 0 AND 86400);
ALTER TABLE `classroom_announcements` ADD COLUMN `reminder_enabled` integer NOT NULL DEFAULT 1 CHECK (`reminder_enabled` IN (0,1));
ALTER TABLE `classroom_announcements` ADD COLUMN `reminder_duration_seconds` integer NOT NULL DEFAULT 3 CHECK (`reminder_duration_seconds` BETWEEN 1 AND 15);
UPDATE `class_wallpapers` SET `wallpaper_id`='' WHERE `wallpaper_id` LIKE 'built-in:%';
UPDATE `device_wallpaper_overrides` SET `wallpaper_id`='' WHERE `wallpaper_id` LIKE 'built-in:%';
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.mode','desktop_clock') WHERE json_valid(`settings`) AND json_extract(`settings`,'$.mode')='standby';
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.empty_strategy','latest') WHERE json_valid(`settings`) AND json_extract(`settings`,'$.empty_strategy')='standby';
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.countdown_end_behavior','desktop_clock') WHERE json_valid(`settings`) AND json_extract(`settings`,'$.countdown_end_behavior')='standby';
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.timer_previous_mode','desktop_clock') WHERE json_valid(`settings`) AND json_extract(`settings`,'$.timer_previous_mode')='standby';
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.desktop_clock_style','dot') WHERE json_valid(`settings`) AND json_extract(`settings`,'$.standby_clock_style')='dot' AND COALESCE(json_extract(`settings`,'$.desktop_clock_style'),'digital')='digital';
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.desktop_clock_style',json_extract(`settings`,'$.standby_clock_style')) WHERE json_valid(`settings`) AND json_extract(`settings`,'$.standby_clock_style') IN ('digital','dot','seven_segment','flip','outline','pixel','particles','analog') AND (json_extract(`settings`,'$.desktop_clock_style') IS NULL OR (json_extract(`settings`,'$.desktop_clock_style')='digital' AND json_extract(`settings`,'$.standby_clock_style')<>'digital'));
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.desktop_clock_hour12',json(CASE WHEN lower(CAST(json_extract(`settings`,'$.standby_clock_hour12') AS TEXT)) IN ('true','1','yes') THEN 'true' ELSE 'false' END)) WHERE json_valid(`settings`) AND json_type(`settings`,'$.standby_clock_hour12') IS NOT NULL AND json_type(`settings`,'$.desktop_clock_hour12') IS NULL;
UPDATE `display_state` SET `settings`=json_set(`settings`,'$.desktop_clock_weekday',json(CASE WHEN lower(CAST(json_extract(`settings`,'$.standby_clock_weekday') AS TEXT)) IN ('true','1','yes') THEN 'true' ELSE 'false' END)) WHERE json_valid(`settings`) AND json_type(`settings`,'$.standby_clock_weekday') IS NOT NULL AND json_type(`settings`,'$.desktop_clock_weekday') IS NULL;
UPDATE `display_state` SET `settings`=json_remove(`settings`,'$.auto_standby','$.standby_clock_style','$.standby_clock_weekday','$.standby_clock_hour12','$.screen_saver_type','$.screen_saver_dynamic','$.screen_saver_speed','$.screen_saver_ambient','$.screen_saver_cycle_seconds','$.screen_saver_color','$.screen_saver_background_color','$.screen_saver_brightness') WHERE json_valid(`settings`);
CREATE TABLE `desktop_clock_fonts` (
  `id` text PRIMARY KEY NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default' REFERENCES `classes`(`class_id`) ON DELETE CASCADE,
  `name` text NOT NULL,
  `filename` text NOT NULL,
  `content_type` text NOT NULL CHECK (`content_type` IN ('font/woff2','font/woff','font/ttf','font/otf')),
  `bytes` integer NOT NULL CHECK (`bytes` BETWEEN 1 AND 3145728),
  `created_at` text NOT NULL
);
CREATE INDEX `idx_desktop_clock_fonts_class` ON `desktop_clock_fonts` (`class_id`,`created_at` DESC);
