CREATE TABLE `scheduled_entries` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `date` text NOT NULL,
  `title` text DEFAULT '' NOT NULL,
  `content` text NOT NULL,
  `publish_at` text NOT NULL,
  `status` text DEFAULT 'pending' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_scheduled_due` ON `scheduled_entries` (`status`,`publish_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_scheduled_pending_date` ON `scheduled_entries` (`date`) WHERE `status` IN ('pending','publishing');
