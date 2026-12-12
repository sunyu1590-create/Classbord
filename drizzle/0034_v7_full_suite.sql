CREATE TABLE IF NOT EXISTS `homework_items` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `subject` text NOT NULL DEFAULT '通用',
  `content` text NOT NULL,
  `due_label` text NOT NULL DEFAULT '明早交',
  `completed` integer NOT NULL DEFAULT 0,
  `pinned` integer NOT NULL DEFAULT 0,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `daily_quotes` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `category` text NOT NULL DEFAULT '每日一言',
  `content` text NOT NULL,
  `author_or_answer` text NOT NULL DEFAULT '',
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `marquee_notices` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `text` text NOT NULL,
  `level` text NOT NULL DEFAULT 'info',
  `active` integer NOT NULL DEFAULT 1,
  `speed_seconds` integer NOT NULL DEFAULT 28,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `qr_share_cards` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `title` text NOT NULL,
  `content` text NOT NULL,
  `active` integer NOT NULL DEFAULT 0,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `photo_wall_items` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `media_id` text NOT NULL,
  `caption` text NOT NULL DEFAULT '',
  `sort_order` integer NOT NULL DEFAULT 0,
  `active` integer NOT NULL DEFAULT 1,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `scene_automations` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL,
  `trigger_time` text NOT NULL,
  `days_json` text NOT NULL DEFAULT '[1,2,3,4,5]',
  `action_type` text NOT NULL DEFAULT 'class_board',
  `payload_json` text NOT NULL DEFAULT '{}',
  `enabled` integer NOT NULL DEFAULT 1,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `share_bundles` (
  `code` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL DEFAULT '课堂学习资料包',
  `item_ids_json` text NOT NULL DEFAULT '[]',
  `expires_at` text NOT NULL,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `terminal_snapshots` (
  `terminal_id` text PRIMARY KEY NOT NULL,
  `system_id` text NOT NULL DEFAULT 'display-os',
  `mode` text NOT NULL DEFAULT '',
  `title` text NOT NULL DEFAULT '',
  `summary_json` text NOT NULL DEFAULT '{}',
  `preview_data_url` text NOT NULL DEFAULT '',
  `captured_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `remote_display_commands` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `command_type` text NOT NULL,
  `payload_json` text NOT NULL DEFAULT '{}',
  `status` text NOT NULL DEFAULT 'pending',
  `created_at` text NOT NULL,
  `acked_at` text NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `classroom_runtime_prefs` (
  `id` integer PRIMARY KEY NOT NULL DEFAULT 1,
  `week_parity` text NOT NULL DEFAULT 'auto',
  `watchdog_reload_hour` integer NOT NULL DEFAULT 3,
  `marquee_enabled` integer NOT NULL DEFAULT 1,
  `daily_quote_enabled` integer NOT NULL DEFAULT 1,
  `photo_wall_idle_minutes` integer NOT NULL DEFAULT 10,
  `updated_at` text NOT NULL
);
