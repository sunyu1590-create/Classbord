CREATE TABLE IF NOT EXISTS `display_state` (
  `id` integer PRIMARY KEY NOT NULL CHECK (`id` = 1),
  `settings` text NOT NULL,
  `config_revision` integer NOT NULL DEFAULT 1,
  `control_source` text NOT NULL DEFAULT 'history' CHECK (`control_source` IN ('history','queue')),
  `current_entry_id` integer,
  `current_page` integer NOT NULL DEFAULT 1 CHECK (`current_page` >= 1),
  `control_revision` integer NOT NULL DEFAULT 1,
  `updated_at` text NOT NULL
);

INSERT OR IGNORE INTO `display_state` (
  `id`,`settings`,`config_revision`,`control_source`,`current_entry_id`,`current_page`,`control_revision`,`updated_at`
) VALUES (
  1,
  '{"mode":"standard","theme":"dark","title_size":58,"body_size":30,"line_height":1.7,"library_visible":true,"library_width":23,"show_brand":true,"show_clock":true,"hide_header_in_immersive":false,"auto_standby":false,"empty_strategy":"latest","wake_on_publish":true,"auto_page_turn":false,"page_interval":12}',
  1,'history',NULL,1,1,strftime('%Y-%m-%dT%H:%M:%fZ','now')
);

CREATE TABLE IF NOT EXISTS `display_terminals` (
  `terminal_id` text PRIMARY KEY NOT NULL,
  `terminal_kind` text NOT NULL DEFAULT 'screen' CHECK (`terminal_kind` IN ('screen','preview')),
  `last_seen` text NOT NULL,
  `entry_id` integer,
  `current_page` integer NOT NULL DEFAULT 1,
  `mode` text NOT NULL DEFAULT 'standard',
  `config_revision` integer NOT NULL DEFAULT 1,
  `control_revision` integer NOT NULL DEFAULT 1
);
