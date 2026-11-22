CREATE TABLE `knowledge_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`source` text DEFAULT 'Cici老师' NOT NULL,
	`origin` text DEFAULT 'native' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_entries_published_date` ON `knowledge_entries` (`date`) WHERE `status` = 'published';
--> statement-breakpoint
CREATE INDEX `idx_entries_status_date` ON `knowledge_entries` (`status`,`date` DESC);
--> statement-breakpoint
CREATE TABLE `knowledge_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entry_id` integer NOT NULL,
	`version_number` integer NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text NOT NULL,
	`created_at` text NOT NULL,
	`change_type` text NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `knowledge_entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_versions_entry_version` ON `knowledge_versions` (`entry_id`,`version_number`);
--> statement-breakpoint
CREATE INDEX `idx_versions_entry` ON `knowledge_versions` (`entry_id`,`version_number` DESC);
--> statement-breakpoint
CREATE TABLE `knowledge_drafts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `knowledge_drafts_date_unique` ON `knowledge_drafts` (`date`);
--> statement-breakpoint
CREATE TABLE `admin_sessions` (
	`sid` text PRIMARY KEY NOT NULL,
	`csrf_token` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_sessions_expiry` ON `admin_sessions` (`expires_at`);
--> statement-breakpoint
CREATE TABLE `system_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`action` text NOT NULL,
	`target` text,
	`details` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_logs_created` ON `system_logs` (`created_at` DESC);
--> statement-breakpoint
CREATE TABLE `migration_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_hash` text NOT NULL,
	`source_path` text NOT NULL,
	`report_path` text NOT NULL,
	`imported_count` integer NOT NULL,
	`skipped_count` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `migration_history_source_hash_unique` ON `migration_history` (`source_hash`);
