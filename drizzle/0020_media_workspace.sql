ALTER TABLE `media_assets` ADD COLUMN `deleted_at` text;
ALTER TABLE `media_assets` ADD COLUMN `last_used_at` text;
ALTER TABLE `display_media_queue` ADD COLUMN `playback_mode` text NOT NULL DEFAULT 'loop';
ALTER TABLE `display_media_queue` ADD COLUMN `pdf_auto_page_seconds` integer;
ALTER TABLE `display_media_queue` ADD COLUMN `video_end_behavior` text NOT NULL DEFAULT 'next';

CREATE TABLE `media_collections` (
  `id` text PRIMARY KEY NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  `name` text NOT NULL,
  `description` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE INDEX `idx_media_collections_class_updated` ON `media_collections` (`class_id`,`updated_at` DESC);

CREATE TABLE `media_collection_items` (
  `class_id` text NOT NULL DEFAULT 'default',
  `collection_id` text NOT NULL,
  `media_id` text NOT NULL,
  `position` integer NOT NULL DEFAULT 0,
  `created_at` text NOT NULL,
  PRIMARY KEY (`class_id`,`collection_id`,`media_id`),
  FOREIGN KEY (`collection_id`) REFERENCES `media_collections`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON DELETE CASCADE
);
CREATE INDEX `idx_media_collection_items_order` ON `media_collection_items` (`class_id`,`collection_id`,`position`);

CREATE TABLE `media_playlists` (
  `id` text PRIMARY KEY NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  `name` text NOT NULL,
  `playback_mode` text NOT NULL DEFAULT 'manual' CHECK (`playback_mode` IN ('manual','sequence','loop','single-loop','shuffle','stop','restore')),
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE INDEX `idx_media_playlists_class_updated` ON `media_playlists` (`class_id`,`updated_at` DESC);

CREATE TABLE `media_playlist_items` (
  `class_id` text NOT NULL DEFAULT 'default',
  `playlist_id` text NOT NULL,
  `media_id` text NOT NULL,
  `position` integer NOT NULL DEFAULT 0,
  `duration_seconds` integer NOT NULL DEFAULT 12 CHECK (`duration_seconds` BETWEEN 3 AND 3600),
  `fit` text NOT NULL DEFAULT 'contain' CHECK (`fit` IN ('contain','cover')),
  `pdf_auto_page_seconds` integer CHECK (`pdf_auto_page_seconds` IS NULL OR `pdf_auto_page_seconds` BETWEEN 5 AND 3600),
  `video_end_behavior` text NOT NULL DEFAULT 'next' CHECK (`video_end_behavior` IN ('next','stop','manual')),
  PRIMARY KEY (`class_id`,`playlist_id`,`position`),
  FOREIGN KEY (`playlist_id`) REFERENCES `media_playlists`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON DELETE CASCADE
);
CREATE INDEX `idx_media_playlist_items_media` ON `media_playlist_items` (`class_id`,`playlist_id`,`media_id`);

CREATE TABLE `display_device_media_queue` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `media_id` text NOT NULL,
  `position` integer NOT NULL,
  `duration_seconds` integer NOT NULL DEFAULT 12 CHECK (`duration_seconds` BETWEEN 3 AND 3600),
  `fit` text NOT NULL DEFAULT 'contain' CHECK (`fit` IN ('contain','cover')),
  `start_page` integer NOT NULL DEFAULT 1 CHECK (`start_page` >= 1),
  `start_at_seconds` integer NOT NULL DEFAULT 0 CHECK (`start_at_seconds` >= 0),
  `playback_mode` text NOT NULL DEFAULT 'manual' CHECK (`playback_mode` IN ('manual','sequence','loop','single-loop','shuffle','stop','restore')),
  `pdf_auto_page_seconds` integer CHECK (`pdf_auto_page_seconds` IS NULL OR `pdf_auto_page_seconds` BETWEEN 5 AND 3600),
  `video_end_behavior` text NOT NULL DEFAULT 'next' CHECK (`video_end_behavior` IN ('next','stop','manual')),
  `return_mode` text NOT NULL DEFAULT '',
  FOREIGN KEY (`media_id`) REFERENCES `media_assets`(`id`) ON DELETE CASCADE
);
CREATE INDEX `idx_device_media_queue_target` ON `display_device_media_queue` (`class_id`,`terminal_id`,`position`);
