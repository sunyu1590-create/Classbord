import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrations = [
  '0000_classnote_initial.sql','0001_display_queue.sql','0002_scheduled_entries.sql',
  '0003_display_remote_control.sql','0004_publish_idempotency.sql','0005_display_terminal_reliability.sql',
  '0006_classroom_tools.sql','0007_classroom_workspace.sql','0008_display_config_history.sql',
  '0009_multi_class_scoping.sql','0010_device_pairing_and_terminal_history.sql','0011_admin_security_settings.sql',
  '0012_classroom_students.sql','0013_device_pairing_attempt_limits.sql','0014_terminal_interaction_state.sql',
  '0015_desktop_clock_and_announcements.sql','0016_desktop_clock_wallpaper_library.sql','0017_device_display_state.sql',
  '0018_device_display_history_scope.sql','0019_course_templates.sql','0020_media_workspace.sql',
  '0021_knowledge_management_and_runtime.sql','0022_admin_login_rate_limits.sql','0023_announcement_lifecycle.sql',
  '0024_learning_task_priority.sql','0025_learning_task_archive.sql','0026_learning_task_recurrence.sql','0027_announcement_presentation.sql','0028_display_os_runtime.sql','0029_display_os_automation.sql','0030_display_os_phase3.sql','0031_display_os_remote_console.sql','0032_classroom_suite_v5.sql','0033_temp_transfer_v6.sql','0034_v7_full_suite.sql'
];

export async function loadLocalMigrations() {
  return Promise.all(migrations.map(async file => {
    const source = await readFile(path.join(root, 'drizzle', file), 'utf8');
    return source.replace(/--> statement-breakpoint/g, '');
  }));
}

export function applyLocalMigrations(database, sources) {
  for (const source of sources) database.exec(source);
  database.pragma('foreign_keys = ON');
}
