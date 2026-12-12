import { createServer } from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import worker from '../dist/server/index.js';
import { loadLocalMigrations } from './local-db-schema.mjs';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const dataDir = path.resolve(process.env.CLASSNOTE_DATA_DIR || '/data');
const objectsDir = path.join(dataDir, 'objects');
const databasesDir = path.join(dataDir, 'classes');
const databasePath = path.join(dataDir, 'classnote.sqlite');
const port = Number.parseInt(process.env.PORT || '3000', 10);
const sessionSecret = process.env.SESSION_SECRET || '';
const migrations = await loadLocalMigrations();

if (Buffer.byteLength(sessionSecret) < 32) throw new Error('SESSION_SECRET must contain at least 32 bytes.');
await Promise.all([mkdir(dataDir, { recursive: true, mode: 0o700 }), mkdir(objectsDir, { recursive: true, mode: 0o700 }), mkdir(databasesDir, { recursive: true, mode: 0o700 })]);

function openDatabase(filename) {
  const database = new Database(filename);
  database.pragma('journal_mode = WAL');
  database.pragma('busy_timeout = 5000');
  database.pragma('foreign_keys = ON');
  database.exec('CREATE TABLE IF NOT EXISTS classnote_runtime_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(database.prepare('SELECT name FROM classnote_runtime_migrations').all().map(row => row.name));
  const names = [
    '0000_classnote_initial.sql','0001_display_queue.sql','0002_scheduled_entries.sql','0003_display_remote_control.sql',
    '0004_publish_idempotency.sql','0005_display_terminal_reliability.sql','0006_classroom_tools.sql','0007_classroom_workspace.sql',
    '0008_display_config_history.sql','0009_multi_class_scoping.sql','0010_device_pairing_and_terminal_history.sql','0011_admin_security_settings.sql',
    '0012_classroom_students.sql','0013_device_pairing_attempt_limits.sql','0014_terminal_interaction_state.sql','0015_desktop_clock_and_announcements.sql',
    '0016_desktop_clock_wallpaper_library.sql','0017_device_display_state.sql','0018_device_display_history_scope.sql','0019_course_templates.sql','0020_media_workspace.sql',
    '0021_knowledge_management_and_runtime.sql','0022_admin_login_rate_limits.sql','0023_announcement_lifecycle.sql',
    '0024_learning_task_priority.sql','0025_learning_task_archive.sql','0026_learning_task_recurrence.sql','0027_announcement_presentation.sql',
    '0028_display_os_runtime.sql','0029_display_os_automation.sql','0030_display_os_phase3.sql','0031_display_os_remote_console.sql',
    '0032_classroom_suite_v5.sql','0033_temp_transfer_v6.sql','0034_v7_full_suite.sql'
  ];
  const byName = new Map(names.map((name, index) => [name, migrations[index]]));
  for (const name of names) {
    if (applied.has(name)) continue;
    const source = byName.get(name);
    if (!source) throw new Error(`Missing database migration: ${name}`);
    database.transaction(() => {
      database.exec(source.replace(/--> statement-breakpoint/g, ''));
      database.prepare('INSERT INTO classnote_runtime_migrations(name,applied_at) VALUES(?,?)').run(name, new Date().toISOString());
    })();
  }
  return database;
}

class LocalStatement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } };
  }
}

const openedDatabases = new Set();
const classDatabaseAdapters = new Map();
const requestDatabaseLeases = new AsyncLocalStorage();
const MAX_CLASS_DATABASE_HANDLES = 32;

function evictIdleClassDatabases() {
  if (classDatabaseAdapters.size <= MAX_CLASS_DATABASE_HANDLES) return;
  const idle = [...classDatabaseAdapters.entries()]
    .filter(([, adapter]) => adapter.activeRequests === 0)
    .sort((left, right) => left[1].lastUsedAt - right[1].lastUsedAt);
  while (classDatabaseAdapters.size > MAX_CLASS_DATABASE_HANDLES && idle.length) {
    const [classId, adapter] = idle.shift();
    classDatabaseAdapters.delete(classId);
    openedDatabases.delete(adapter.database);
    try { adapter.database.close(); } catch (cause) { console.error('ClassNote class database close failed', cause?.message || cause); }
  }
}

async function withDatabaseRequest(callback) {
  const leases = new Set();
  return requestDatabaseLeases.run(leases, async () => {
    try { return await callback(); }
    finally {
      for (const adapter of leases) {
        adapter.activeRequests = Math.max(0, adapter.activeRequests - 1);
        adapter.lastUsedAt = Date.now();
      }
      evictIdleClassDatabases();
    }
  });
}

function makeAdapter(database, classAware = false) {
  openedDatabases.add(database);
  const adapter = {
    database,
    activeRequests: 0,
    lastUsedAt: Date.now(),
    prepare(sql) { return new LocalStatement(database, sql); },
    async batch(statements) {
      const transaction = database.transaction(() => statements.map(statement => statement.run()));
      return transaction();
    }
  };
  if (classAware) {
    adapter.forClass = classId => {
      if (typeof classId !== 'string' || !/^[A-Za-z0-9_-]{3,80}$/.test(classId)) throw new Error('Class scope is invalid.');
      if (classId === 'default') return adapter;
      let scoped = classDatabaseAdapters.get(classId);
      if (!scoped) {
        const key = createHash('sha256').update(classId).digest('hex');
        scoped = makeAdapter(openDatabase(path.join(databasesDir, `${key}.sqlite`)));
        classDatabaseAdapters.set(classId, scoped);
      }
      scoped.lastUsedAt = Date.now();
      const leases = requestDatabaseLeases.getStore();
      if (leases && !leases.has(scoped)) {
        scoped.activeRequests++;
        leases.add(scoped);
      }
      evictIdleClassDatabases();
      return scoped;
    };
  }
  return adapter;
}

const sqlite = openDatabase(databasePath);
const DB = makeAdapter(sqlite, true);

function safeObjectPath(key) {
  if (typeof key !== 'string' || !key || key.includes('\0') || key.startsWith('/')) throw new Error('Object key is invalid.');
  const segments = key.split('/');
  if (segments.some(segment => !segment || segment === '.' || segment === '..' || segment.includes(path.sep))) throw new Error('Object key is invalid.');
  const file = path.resolve(objectsDir, ...segments);
  if (!file.startsWith(`${objectsDir}${path.sep}`)) throw new Error('Object key is invalid.');
  return file;
}

class LocalPrivateBucket {
  async put(key, body, options = {}) {
    const file = safeObjectPath(key);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const bytes = typeof body === 'string' ? Buffer.from(body) : Buffer.from(body);
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' });
    await rename(temporary, file);
    await writeFile(`${file}.meta.json`, JSON.stringify({
      httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {}, uploaded: new Date().toISOString()
    }), { mode: 0o600 });
  }

  async get(key, options = {}) {
    const file = safeObjectPath(key);
    let info;
    try { info = await stat(file); } catch (cause) { if (cause?.code === 'ENOENT') return null; throw cause; }
    let metadata = {};
    try { metadata = JSON.parse(await readFile(`${file}.meta.json`, 'utf8')); } catch {}
    const requested = options?.range && typeof options.range === 'object' ? options.range : null;
    const offset = requested ? Math.max(0, Math.min(info.size, Number(requested.offset) || 0)) : 0;
    const length = requested ? Math.max(0, Math.min(info.size - offset, Number(requested.length) || 0)) : info.size;
    const end = length ? offset + length - 1 : offset;
    return {
      body: length ? Readable.toWeb(createReadStream(file, { start: offset, end })) : new ReadableStream({ start(controller) { controller.close(); } }),
      arrayBuffer: async () => {
        const bytes = await readFile(file);
        return Uint8Array.from(requested ? bytes.subarray(offset, offset + length) : bytes).buffer;
      },
      size: info.size,
      httpMetadata: metadata.httpMetadata || {},
      customMetadata: metadata.customMetadata || {}
    };
  }

  async list({ prefix = '', cursor, limit = 1000 } = {}) {
    const keys = [];
    async function walk(directory, relative = '') {
      for (const entry of await readdir(directory, { withFileTypes: true }).catch(cause => cause?.code === 'ENOENT' ? [] : Promise.reject(cause))) {
        const child = path.join(directory, entry.name);
        const key = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) await walk(child, key);
        else if (entry.isFile() && !entry.name.endsWith('.meta.json') && !entry.name.endsWith('.tmp')) keys.push(key);
      }
    }
    await walk(objectsDir);
    const filtered = keys.filter(key => key.startsWith(prefix)).sort();
    let offset = 0;
    if (cursor) { try { offset = Math.max(0, Number(Buffer.from(cursor, 'base64url').toString('utf8')) || 0); } catch {} }
    const count = Math.max(1, Math.min(1000, Number(limit) || 1000));
    const pageKeys = filtered.slice(offset, offset + count);
    const objects = await Promise.all(pageKeys.map(async key => {
      const file = safeObjectPath(key);
      const [info, metadata] = await Promise.all([stat(file), readFile(`${file}.meta.json`, 'utf8').then(JSON.parse).catch(() => ({}))]);
      return { key, size: info.size, uploaded: new Date(metadata.uploaded || info.mtime), customMetadata: metadata.customMetadata || {} };
    }));
    const next = offset + pageKeys.length;
    return { objects, truncated: next < filtered.length, cursor: next < filtered.length ? Buffer.from(String(next)).toString('base64url') : undefined };
  }

  async delete(key) {
    const file = safeObjectPath(key);
    await Promise.all([rm(file, { force: true }), rm(`${file}.meta.json`, { force: true })]);
  }
}

async function runtimeDiagnostics() {
  const memory = process.memoryUsage();
  let storage = { status: 'unavailable', detail: '存储空间暂不可用。' };
  try {
    const info = await statfs(dataDir);
    const blockSize = Number(info.bsize || 0);
    storage = { status: 'normal', total_bytes: Number(info.blocks || 0) * blockSize, available_bytes: Number(info.bavail || 0) * blockSize };
  } catch {}
  return {
    status: 'normal', platform: 'Tencent Cloud CVM / SQLite / private local object storage',
    uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
    cpu: { logical_cores: os.cpus().length, load_average: os.loadavg().map(value => Number(value.toFixed(2))) },
    memory: { process_rss_bytes: memory.rss, process_heap_used_bytes: memory.heapUsed, system_total_bytes: os.totalmem(), system_free_bytes: os.freemem() },
    storage
  };
}

const env = {
  DB,
  DATABASE_CAPABILITIES: {
    dialect: 'sqlite',
    label: '腾讯云 CVM · SQLite · 本地对象存储',
    async getMetrics() {
      const files = await Promise.all([databasePath, `${databasePath}-wal`, `${databasePath}-shm`].map(async filename => {
        try { return { filename: path.basename(filename), size_bytes: (await stat(filename)).size }; }
        catch (cause) { if (cause?.code === 'ENOENT') return { filename: path.basename(filename), size_bytes: 0 }; throw cause; }
      }));
      return { size_bytes: files.reduce((sum, file) => sum + file.size_bytes, 0), files };
    }
  },
  BUCKET: new LocalPrivateBucket(),
  SESSION_SECRET: sessionSecret,
  ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH || '',
  BACKUP_RETENTION: process.env.BACKUP_RETENTION || '20',
  PUBLIC_BASE_URL: process.env.CLASSNOTE_PUBLIC_BASE_URL || '',
  RUNTIME_PLATFORM: '腾讯云 CVM / SQLite / 私有本地对象存储',
  RUNTIME_DIAGNOSTICS: runtimeDiagnostics,
  UPTIME_SECONDS: () => Math.floor((Date.now() - startedAt) / 1000)
};
const startedAt = Date.now();

const lastScheduledRuns = new Set();
let scheduleTickPromise = null;
async function runScheduleTick() {
  if (scheduleTickPromise) return scheduleTickPromise;
  scheduleTickPromise = (async () => {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const due = [];
    if (now.getUTCHours() >= 2) {
      due.push({ key: `daily:${day}`, cron: '0 2 * * *' });
      if (now.getUTCDay() === 1) due.push({ key: `weekly:${day}`, cron: '0 2 * * 1' });
      if (now.getUTCDate() === 1) due.push({ key: `monthly:${day}`, cron: '0 2 1 * *' });
    }
    const keys = new Set(due.map(item => item.key));
    for (const key of lastScheduledRuns) if (!keys.has(key)) lastScheduledRuns.delete(key);
    const publishSucceeded = await withDatabaseRequest(() => worker.scheduled({ cron: '' }, env));
    if (!publishSucceeded) return;
    for (const item of due) {
      if (lastScheduledRuns.has(item.key)) continue;
      await withDatabaseRequest(() => worker.scheduled({ cron: item.cron }, env));
      lastScheduledRuns.add(item.key);
    }
  })().catch(cause => console.error('ClassNote CVM scheduler failed', cause?.stack || cause)).finally(() => { scheduleTickPromise = null; });
  return scheduleTickPromise;
}

void runScheduleTick();
const scheduler = setInterval(() => { void runScheduleTick(); }, 60_000);
scheduler.unref?.();

const server = createServer(async (incoming, outgoing) => {
  const url = incoming.url || '/';
  if (url === '/healthz' && (incoming.method === 'GET' || incoming.method === 'HEAD')) {
    outgoing.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    outgoing.end(incoming.method === 'HEAD' ? undefined : JSON.stringify({ ok: true, service: 'classnote-cvm' }));
    return;
  }
  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) for (const item of value) headers.append(name, item);
      else if (value !== undefined) headers.set(name, value);
    }
    const forwardedProto = String(incoming.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const protocol = forwardedProto === 'https' ? 'https' : 'http';
    const forwardedHost = String(incoming.headers['x-forwarded-host'] || incoming.headers.host || `localhost:${port}`).split(',')[0].trim();
    const request = new Request(`${protocol}://${forwardedHost}${url}`, {
      method: incoming.method,
      headers,
      ...(incoming.method === 'GET' || incoming.method === 'HEAD' ? {} : { body: incoming, duplex: 'half' })
    });
    const response = await withDatabaseRequest(() => worker.fetch(request, env));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    if (!response.body || incoming.method === 'HEAD') { outgoing.end(); return; }
    const body = Readable.fromWeb(response.body);
    body.once('error', cause => { console.error('ClassNote response stream failed', cause?.stack || cause); outgoing.destroy(cause); });
    body.pipe(outgoing);
  } catch (cause) {
    console.error('ClassNote CVM request failed', randomUUID(), cause?.stack || cause);
    if (!outgoing.headersSent) outgoing.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    outgoing.end(JSON.stringify({ success: false, data: null, message: 'Server temporarily unavailable.' }));
  }
});

server.requestTimeout = 120_000;
server.headersTimeout = 125_000;
server.listen(port, '0.0.0.0', () => console.info(`ClassNote CVM listening on port ${port}.`));

async function shutdown(signal) {
  console.info(`ClassNote CVM received ${signal}.`);
  clearInterval(scheduler);
  server.close(() => {
    for (const database of openedDatabases) { try { database.close(); } catch {} }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
process.on('SIGINT', () => { void shutdown('SIGINT'); });
