CREATE TABLE `display_queue` (
  `entry_id` integer PRIMARY KEY NOT NULL REFERENCES `knowledge_entries`(`id`) ON DELETE CASCADE,
  `position` integer NOT NULL
);
