CREATE TABLE IF NOT EXISTS `class_students` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `class_id` TEXT NOT NULL DEFAULT 'default',
  `name` TEXT NOT NULL CHECK (length(trim(`name`)) BETWEEN 1 AND 80),
  `group_name` TEXT NOT NULL DEFAULT '' CHECK (length(`group_name`) <= 80),
  `status` TEXT NOT NULL DEFAULT 'active' CHECK (`status` IN ('active','archived')),
  `created_at` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS `idx_class_students_group_status` ON `class_students` (`group_name`,`status`,`name`);

CREATE TABLE IF NOT EXISTS `classroom_roll_call_draws` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `class_id` TEXT NOT NULL DEFAULT 'default',
  `session_id` TEXT NOT NULL CHECK (length(`session_id`) BETWEEN 8 AND 80),
  `draw_id` TEXT NOT NULL CHECK (length(`draw_id`) BETWEEN 8 AND 80),
  `student_id` INTEGER NOT NULL REFERENCES `class_students`(`id`) ON DELETE CASCADE,
  `drawn_at` TEXT NOT NULL,
  UNIQUE (`class_id`,`session_id`,`student_id`)
);
CREATE INDEX IF NOT EXISTS `idx_roll_call_session` ON `classroom_roll_call_draws` (`session_id`,`drawn_at`);
