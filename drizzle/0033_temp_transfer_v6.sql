CREATE TABLE IF NOT EXISTS `temp_transfer_items` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `token` text NOT NULL DEFAULT '',
  `item_type` text NOT NULL DEFAULT 'text',
  `title` text NOT NULL DEFAULT '',
  `text_content` text NOT NULL DEFAULT '',
  `media_id` text NOT NULL DEFAULT '',
  `content_type` text NOT NULL DEFAULT '',
  `bytes` integer NOT NULL DEFAULT 0,
  `sender_role` text NOT NULL DEFAULT 'mobile',
  `sender_label` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'approved',
  `send_to_whiteboard` integer NOT NULL DEFAULT 0,
  `promoted_media_id` text NOT NULL DEFAULT '',
  `expires_at` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_temp_transfer_items_created` ON `temp_transfer_items` (`created_at` DESC, `id` DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `temp_transfer_config` (
  `id` integer PRIMARY KEY NOT NULL DEFAULT 1,
  `require_approval` integer NOT NULL DEFAULT 0,
  `retention_hours` integer NOT NULL DEFAULT 24,
  `active_present_item_id` integer DEFAULT NULL,
  `updated_at` text NOT NULL
);
