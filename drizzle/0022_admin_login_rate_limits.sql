ALTER TABLE `admin_sessions` ADD COLUMN `password_authenticated` integer NOT NULL DEFAULT 0 CHECK (`password_authenticated` IN (0,1));
--> statement-breakpoint
CREATE TABLE `admin_login_attempt_limits` (
	`source_key` text PRIMARY KEY NOT NULL,
	`window_started_at` text NOT NULL,
	`attempts` integer NOT NULL DEFAULT 0 CHECK (`attempts` BETWEEN 0 AND 100),
	`blocked_until` text NOT NULL DEFAULT '',
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_admin_login_attempt_updated` ON `admin_login_attempt_limits` (`updated_at`);
