ALTER TABLE `knowledge_entries` ADD COLUMN `client_request_id` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_entries_client_request_id` ON `knowledge_entries` (`client_request_id`) WHERE `client_request_id` IS NOT NULL;
