import { createHash } from 'node:crypto';
import { createGunzip } from 'node:zlib';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadLocalMigrations } from './local-db-schema.mjs';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(process.env.CLASSNOTE_DATA_DIR || '/data');
const databasePath = path.join(dataDir, 'classnote.sqlite');
const inputPath = process.argv[2];
if (!inputPath) throw new Error('Usage: node scripts/import-cvm-snapshot.mjs <snapshot.json|snapshot.json.gz>');

await mkdir(dataDir, { recursive: true, mode: 0o700 });
const bytes = await (inputPath.endsWith('.gz')
  ? new Promise((resolve, reject) => {
      const chunks = [];
      createReadStream(inputPath).pipe(createGunzip()).on('data', chunk => chunks.push(chunk)).on('error', reject).on('end', () => resolve(Buffer.concat(chunks)));
    })
  : readFile(inputPath));
const snapshot = JSON.parse(bytes.toString('utf8'));
if (!snapshot || !['classnote-cloudbase-predeploy-export-v1', 'classnote-d1-backup-v1'].includes(snapshot.format) || !snapshot.tables || typeof snapshot.tables !== 'object') {
  throw new Error('Unsupported snapshot format. Expected a ClassNote table export.');
}
const snapshotHash = createHash('sha256').update(bytes).digest('hex');
const marker = path.join(dataDir, `imported-${snapshotHash}.json`);
try {
  const prior = JSON.parse(await readFile(marker, 'utf8'));
  console.log(`Snapshot already imported at ${prior.imported_at}; no changes made.`);
  process.exit(0);
} catch {}

const database = new Database(databasePath);
database.pragma('journal_mode = WAL');
database.pragma('busy_timeout = 5000');
database.pragma('foreign_keys = ON');
database.exec('CREATE TABLE IF NOT EXISTS classnote_runtime_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
const migrationFiles = [
  '0000_classnote_initial.sql','0001_display_queue.sql','0002_scheduled_entries.sql','0003_display_remote_control.sql',
  '0004_publish_idempotency.sql','0005_display_terminal_reliability.sql','0006_classroom_tools.sql','0007_classroom_workspace.sql',
  '0008_display_config_history.sql','0009_multi_class_scoping.sql','0010_device_pairing_and_terminal_history.sql','0011_admin_security_settings.sql',
  '0012_classroom_students.sql','0013_device_pairing_attempt_limits.sql','0014_terminal_interaction_state.sql','0015_desktop_clock_and_announcements.sql',
  '0016_desktop_clock_wallpaper_library.sql','0017_device_display_state.sql','0018_device_display_history_scope.sql','0019_course_templates.sql','0020_media_workspace.sql',
  '0021_knowledge_management_and_runtime.sql','0022_admin_login_rate_limits.sql','0023_announcement_lifecycle.sql',
  '0024_learning_task_priority.sql','0025_learning_task_archive.sql','0026_learning_task_recurrence.sql','0027_announcement_presentation.sql','0028_display_os_runtime.sql','0029_display_os_automation.sql','0030_display_os_phase3.sql'
];
const migrations = await loadLocalMigrations();
const applied = new Set(database.prepare('SELECT name FROM classnote_runtime_migrations').all().map(row => row.name));
for (let index = 0; index < migrationFiles.length; index++) {
  const name = migrationFiles[index];
  if (applied.has(name)) continue;
  database.transaction(() => {
    database.exec(migrations[index].replace(/--> statement-breakpoint/g, ''));
    database.prepare('INSERT INTO classnote_runtime_migrations(name,applied_at) VALUES(?,?)').run(name, new Date().toISOString());
  })();
}

const tables = snapshot.tables;
const knownTables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
const counts = {};
const skipped = [];
const pendingCommandStatuses = new Set(['pending']);
database.pragma('foreign_keys = OFF');
try {
  database.transaction(() => {
    for (const [table, rows] of Object.entries(tables)) {
      if (!Array.isArray(rows) || !knownTables.has(table) || table === 'classnote_runtime_migrations' || table === 'sqlite_sequence') {
        if (Array.isArray(rows) && rows.length) skipped.push({ table, reason: 'unknown table' });
        continue;
      }
      const columns = database.prepare(`PRAGMA table_info("${table.replaceAll('"', '""')}")`).all();
      const columnNames = new Set(columns.map(column => column.name));
      const selected = [...new Set(rows.flatMap(row => row && typeof row === 'object' && !Array.isArray(row) ? Object.keys(row) : []))]
        .filter(name => columnNames.has(name));
      if (rows.length && selected.length === 0) { skipped.push({ table, reason: 'no matching columns' }); continue; }
      database.exec(`DELETE FROM "${table.replaceAll('"', '""')}"`);
      if (!rows.length) { counts[table] = 0; continue; }
      const sql = `INSERT INTO "${table.replaceAll('"', '""')}" (${selected.map(name => `"${name.replaceAll('"', '""')}"`).join(',')}) VALUES (${selected.map(() => '?').join(',')})`;
      const insert = database.prepare(sql);
      let inserted = 0;
      for (const row of rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
        const values = selected.map(name => {
          let value = row[name] ?? null;
          const columnType = String(columns.find(column => column.name === name)?.type || '').toUpperCase();
          if (columnType.includes('INT') && typeof value === 'string') {
            if (value === 'true' || value === 't') value = 1;
            else if (value === 'false' || value === 'f') value = 0;
            else if (/^-?\d+$/.test(value)) value = Number(value);
          } else if ((columnType.includes('REAL') || columnType.includes('NUMERIC')) && typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
            value = Number(value);
          }
          if (table === 'display_commands' && name === 'status' && pendingCommandStatuses.has(value)) value = 'expired';
          if (table === 'display_commands' && name === 'error' && pendingCommandStatuses.has(row.status)) value = 'Command expired during server migration.';
          if (table === 'class_backup_records' && name === 'status' && value === 'complete') value = 'failed';
          if (table === 'class_backup_records' && name === 'error' && row.status === 'complete') value = 'Backup object was not included in the database export.';
          return value;
        });
        insert.run(...values);
        inserted++;
      }
      counts[table] = inserted;
    }
  })();
} finally {
  database.pragma('foreign_keys = ON');
}

const fkViolations = database.prepare('PRAGMA foreign_key_check').all();
if (fkViolations.length) {
  database.close();
  throw new Error(`Snapshot import produced ${fkViolations.length} foreign key violations. No import marker was written.`);
}
const digest = database.prepare('SELECT COUNT(*) AS count FROM knowledge_entries').get().count;
const importedAt = new Date().toISOString();
const result = { format: snapshot.format, snapshot_hash: snapshotHash, imported_at: importedAt, knowledge_entries: digest, counts, skipped };
await writeFile(marker, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
database.close();
console.log(JSON.stringify(result, null, 2));
