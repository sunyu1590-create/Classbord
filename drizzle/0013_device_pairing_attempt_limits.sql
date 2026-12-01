CREATE TABLE `device_pairing_attempt_limits` (
  `attempt_key` text PRIMARY KEY NOT NULL,
  `window_started_at` text NOT NULL,
  `attempts` integer NOT NULL DEFAULT 0 CHECK (`attempts` BETWEEN 0 AND 20),
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_pairing_attempt_updated` ON `device_pairing_attempt_limits` (`updated_at`);
