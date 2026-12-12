-- Classroom Suite v5: Exam Focus Mode, Daily Board (Duty / Countdowns / Points),
-- Quick QR Upload to Screen/Whiteboard, Temporary Interruption with Auto-Restore,
-- Eye-Care & Multi-Terminal Fleet Tags/Health.

CREATE TABLE IF NOT EXISTS `exam_sessions` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `title` text NOT NULL,
  `subject` text NOT NULL DEFAULT '',
  `start_time` text NOT NULL DEFAULT '',
  `end_time` text NOT NULL DEFAULT '',
  `reminder_minutes` integer NOT NULL DEFAULT 15,
  `discipline_note` text NOT NULL DEFAULT '请保持考场安静，独立作答，禁止交头接耳。',
  `lock_screen` integer NOT NULL DEFAULT 1,
  `status` text NOT NULL DEFAULT 'scheduled',
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);

CREATE TABLE IF NOT EXISTS `duty_groups` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `group_name` text NOT NULL,
  `members_json` text NOT NULL DEFAULT '[]',
  `sort_order` integer NOT NULL DEFAULT 0,
  `is_active` integer NOT NULL DEFAULT 0,
  `active_date` text NOT NULL DEFAULT '',
  `note` text NOT NULL DEFAULT '',
  `updated_at` text NOT NULL
);

CREATE TABLE IF NOT EXISTS `class_countdowns` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `title` text NOT NULL,
  `target_date` text NOT NULL,
  `color` text NOT NULL DEFAULT '#0a84ff',
  `pinned` integer NOT NULL DEFAULT 0,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);

CREATE TABLE IF NOT EXISTS `group_points` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `name` text NOT NULL,
  `score` integer NOT NULL DEFAULT 0,
  `color` text NOT NULL DEFAULT '#30d158',
  `updated_at` text NOT NULL
);

CREATE TABLE IF NOT EXISTS `quick_upload_tokens` (
  `token` text PRIMARY KEY NOT NULL,
  `terminal_id` text NOT NULL DEFAULT '',
  `expires_at` text NOT NULL,
  `require_approval` integer NOT NULL DEFAULT 0,
  `max_uploads` integer NOT NULL DEFAULT 10,
  `upload_count` integer NOT NULL DEFAULT 0,
  `status` text NOT NULL DEFAULT 'active',
  `created_at` text NOT NULL
);

CREATE TABLE IF NOT EXISTS `quick_uploads` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `token` text NOT NULL,
  `media_id` text NOT NULL,
  `filename` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'approved',
  `send_to_whiteboard` integer NOT NULL DEFAULT 0,
  `created_at` text NOT NULL
);

CREATE TABLE IF NOT EXISTS `temp_interruptions` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `type` text NOT NULL DEFAULT 'notice',
  `title` text NOT NULL,
  `content` text NOT NULL DEFAULT '',
  `duration_seconds` integer NOT NULL DEFAULT 180,
  `started_at` text NOT NULL,
  `ends_at` text NOT NULL,
  `auto_restore` integer NOT NULL DEFAULT 1,
  `previous_app` text NOT NULL DEFAULT '',
  `previous_mode` text NOT NULL DEFAULT '',
  `status` text NOT NULL DEFAULT 'active',
  `created_at` text NOT NULL
);

CREATE TABLE IF NOT EXISTS `device_fleet_meta` (
  `terminal_id` text PRIMARY KEY NOT NULL,
  `tags_json` text NOT NULL DEFAULT '[]',
  `health_json` text NOT NULL DEFAULT '{}',
  `updated_at` text NOT NULL
);
