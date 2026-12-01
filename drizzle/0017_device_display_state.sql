CREATE TABLE `display_device_states` (
  `class_id` text NOT NULL DEFAULT 'default',
  `terminal_id` text NOT NULL,
  `settings_json` text NOT NULL DEFAULT '{}',
  `config_revision` integer NOT NULL DEFAULT 0,
  `control_source` text NOT NULL DEFAULT 'history',
  `current_entry_id` integer,
  `current_page` integer NOT NULL DEFAULT 1,
  `control_revision` integer NOT NULL DEFAULT 0,
  `updated_at` text NOT NULL,
  PRIMARY KEY (`class_id`,`terminal_id`),
  FOREIGN KEY (`terminal_id`) REFERENCES `class_devices`(`terminal_id`) ON DELETE CASCADE
);
CREATE INDEX `idx_display_device_states_terminal` ON `display_device_states` (`terminal_id`);
