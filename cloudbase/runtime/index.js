import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import worker from './worker.bundle.js';

const envId = process.env.CLOUDBASE_ENV_ID || process.env.TCB_ENV_ID;
const region = process.env.CLOUDBASE_REGION || 'ap-shanghai';
const bucketId = process.env.CLOUDBASE_STORAGE_BUCKET || 'classnote-private';
const storageKey = process.env.CLOUDBASE_STORAGE_API_KEY;
const sessionSecret = process.env.SESSION_SECRET;
const port = Number.parseInt(process.env.PORT || '3000', 10);
const startedAt = Date.now();

if (!envId) throw new Error('CLOUDBASE_ENV_ID is required.');
if (!storageKey) throw new Error('CLOUDBASE_STORAGE_API_KEY is required.');
if (typeof sessionSecret !== 'string' || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 bytes.');
}

class PostgresD1Adapter {
  constructor({ apiBase, envId: environmentId, accessToken }) {
    this.apiBase = apiBase;
    this.environmentId = environmentId;
    this.accessToken = accessToken;
  }

  prepare(sql) { return new PostgresD1Statement(this, sql); }

  forClass(classId) {
    if (typeof classId !== 'string' || !/^[A-Za-z0-9_-]{3,80}$/.test(classId)) throw new Error('Class scope is invalid.');
    return new PostgresD1ClassScope(this, classId);
  }

  async execute(sql) {
    const response = await fetch(`${this.apiBase}/v1/rdb/exec-pgsql`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, role: 'cloudbase_postgres' })
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`CloudBase PostgreSQL HTTP ${response.status}: ${payload?.message || payload?.code || 'request failed'}`);
    const result = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
    const rows = result.map(normalizeRow);
    return { rows, affectedRows: rows.length };
  }

  async executeScoped(classId, sql, mode) {
    const statement = `SELECT public.classnote_scoped_execute(${toSqlLiteral(classId)},${toSqlLiteral(sql)},${toSqlLiteral(mode)}) AS classnote_result`;
    const result = await this.execute(statement);
    let envelope = result.rows[0]?.classnote_result;
    if (typeof envelope === 'string') {
      try { envelope = JSON.parse(envelope); } catch { throw new Error('CloudBase returned an invalid scoped query response.'); }
    }
    if (!envelope || !Array.isArray(envelope.rows)) throw new Error('CloudBase returned an incomplete scoped query response.');
    return { rows: envelope.rows.map(normalizeRow), affectedRows: Number(envelope.affectedRows || 0) };
  }

  async batch(statements) {
    if (!Array.isArray(statements) || statements.length === 0) return [];
    const queries = JSON.stringify(statements.map(statement => compileSql(statement.sql, statement.values)));
    const payload = toSqlLiteral(queries);
    const result = await this.execute(`SELECT public.classnote_batch(${payload}::jsonb) AS statements_executed`);
    return [{ meta: { changes: Number(result.rows[0]?.statements_executed || 0) } }];
  }

  async batchScoped(classId, statements) {
    if (!Array.isArray(statements) || statements.length === 0) return [];
    const queries = JSON.stringify(statements.map(statement => compileSql(statement.sql, statement.values)));
    const statement = `SELECT public.classnote_batch_scoped(${toSqlLiteral(classId)},${toSqlLiteral(queries)}::jsonb) AS statements_executed`;
    const result = await this.execute(statement);
    return [{ meta: { changes: Number(result.rows[0]?.statements_executed || 0) } }];
  }

  async resetSequences() {
    const tables = ['knowledge_entries', 'knowledge_versions', 'knowledge_drafts', 'scheduled_entries', 'system_logs', 'migration_history', 'class_schedule_specials', 'display_plans', 'display_scenarios', 'information_layouts', 'display_media_queue', 'whiteboard_snapshots', 'display_config_presets', 'display_config_history', 'class_students', 'classroom_roll_call_draws'];
    for (const table of tables) {
      await this.execute(`SELECT setval(pg_get_serial_sequence('public.${table}', 'id'),\n` +
        ` GREATEST(COALESCE((SELECT MAX(id) FROM public.${table}), 1), 1),\n` +
        ` EXISTS(SELECT 1 FROM public.${table}))`);
    }
  }
}

class PostgresD1Statement {
  constructor(adapter, sql, classId = null) {
    this.adapter = adapter;
    this.sql = sql;
    this.classId = classId;
    this.values = [];
  }

  bind(...values) { this.values = values; return this; }
  async first() {
    const sql = compileSql(this.sql, this.values);
    return (await (this.classId ? this.adapter.executeScoped(this.classId, sql, 'query') : this.adapter.execute(sql))).rows[0] || null;
  }
  async all() {
    const sql = compileSql(this.sql, this.values);
    return { results: (await (this.classId ? this.adapter.executeScoped(this.classId, sql, 'query') : this.adapter.execute(sql))).rows };
  }

  async run() {
    const sql = appendReturningId(this.sql);
    const compiled = compileSql(sql, this.values);
    const result = await (this.classId ? this.adapter.executeScoped(this.classId, compiled, 'run') : this.adapter.execute(compiled));
    const inserted = result.rows[0]?.id;
    return { meta: { changes: result.affectedRows || result.rows.length, last_row_id: inserted === undefined ? undefined : Number(inserted) } };
  }
}

class PostgresD1ClassScope {
  constructor(adapter, classId) { this.adapter = adapter; this.classId = classId; }
  prepare(sql) { return new PostgresD1Statement(this.adapter, sql, this.classId); }
  batch(statements) { return this.adapter.batchScoped(this.classId, statements); }
}

class CloudBaseStorageAdapter {
  constructor({ apiBase, envId: environmentId, bucketId: bucket, accessToken }) {
    this.apiBase = apiBase;
    this.envId = environmentId;
    this.bucketId = bucket;
    this.accessToken = accessToken;
  }

  async put(key, body, options = {}) {
    const bytes = typeof body === 'string' ? Buffer.from(body) : Buffer.from(body);
    const method = options.upsert === false ? 'POST' : 'PUT';
    await this.requestObject(method, key, {
      headers: {
        'Content-Type': options.httpMetadata?.contentType || 'application/octet-stream',
        'Cache-Control': options.httpMetadata?.cacheControl || 'private, no-store',
        ...(options.customMetadata ? { 'x-metadata': Buffer.from(JSON.stringify(options.customMetadata)).toString('base64') } : {})
      },
      body: bytes
    });
  }

  async get(key) {
    const response = await this.requestObject('GET', key, {}, { allowNotFound: true });
    if (!response) return null;
    const body = response.body;
    return {
      body,
      arrayBuffer: () => response.arrayBuffer(),
      size: Number(response.headers.get('content-length') || 0),
      httpMetadata: { contentType: response.headers.get('content-type') || '' },
      customMetadata: {}
    };
  }

  async list({ prefix = '', cursor, limit = 1000 }) {
    const response = await fetch(`${this.apiBase}/v1/storages/object/list/${encodeURIComponent(this.bucketId)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, cursor, limit: Math.max(1, Math.min(1000, limit)), withDelimiter: false, sortBy: { column: 'name', order: 'asc' } })
    });
    const page = await this.readJson(response);
    return {
      objects: (Array.isArray(page.objects) ? page.objects : []).map(item => ({
        key: item.name,
        size: Number(item.size || item.metadata?.size || 0),
        uploaded: new Date(item.created_at || item.updated_at || Date.now()),
        customMetadata: item.metadata || {}
      })),
      truncated: Boolean(page.hasNext),
      cursor: page.nextCursor
    };
  }

  async delete(key) {
    await this.requestObject('DELETE', key, {}, { allowNotFound: true });
  }

  async requestObject(method, key, options = {}, { allowNotFound = false } = {}) {
    const objectPath = String(key).split('/').map(encodeURIComponent).join('/');
    const response = await fetch(`${this.apiBase}/v1/storages/object/${encodeURIComponent(this.bucketId)}/${objectPath}`, {
      ...options,
      method,
      headers: { Authorization: `Bearer ${this.accessToken}`, ...options.headers }
    });
    if (allowNotFound && response.status === 404) return null;
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(`CloudBase Storage HTTP ${response.status}: ${payload?.message || payload?.code || 'request failed'}`);
    }
    return response;
  }

  async readJson(response) {
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`CloudBase Storage HTTP ${response.status}: ${payload?.message || payload?.code || 'request failed'}`);
    return payload?.data || payload || {};
  }
}


const integerColumns = new Set(['id', 'entry_id', 'version_number', 'position', 'count', 'imported_count', 'skipped_count', 'size', 'priority', 'pinned', 'revision', 'bytes', 'duration_seconds', 'course_id', 'weekday', 'active', 'enabled']);

const apiBase = `https://${envId}.api.tcloudbasegateway.com`;
const db = new PostgresD1Adapter({ apiBase, envId, accessToken: storageKey });
const bucket = new CloudBaseStorageAdapter({ apiBase, envId, bucketId, accessToken: storageKey });
const env = {
  DB: db,
  DATABASE_CAPABILITIES: {
    dialect: 'postgresql',
    label: '腾讯云 CloudBase · PostgreSQL · 私有对象存储',
    async getMetrics(database) {
      const row = await database.prepare('SELECT pg_database_size(current_database()) AS size_bytes').first();
      return { size_bytes: Number(row?.size_bytes) };
    }
  },
  BUCKET: bucket,
  SESSION_SECRET: sessionSecret,
  ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH || '',
  BACKUP_RETENTION: process.env.BACKUP_RETENTION || '20',
  RUNTIME_PLATFORM: '腾讯云 CloudRun',
  UPTIME_SECONDS: () => Math.floor((Date.now() - startedAt) / 1000)
};

await db.prepare('SELECT 1 AS connected').first();
console.info('ClassNote connected to CloudBase PostgreSQL and private Storage.');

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

    const publishSucceeded = await worker.scheduled({ cron: '' }, env);
    if (!publishSucceeded) return;
    for (const item of due) {
      if (lastScheduledRuns.has(item.key)) continue;
      if (await worker.scheduled({ cron: item.cron }, env)) lastScheduledRuns.add(item.key);
    }
  })().catch(cause => {
    console.error('ClassNote CloudRun scheduler failed', cause?.stack || cause);
  }).finally(() => { scheduleTickPromise = null; });
  return scheduleTickPromise;
}

void runScheduleTick();
const scheduler = setInterval(() => { void runScheduleTick(); }, 60_000);
scheduler.unref?.();

const server = createServer(async (incoming, outgoing) => {
  const url = incoming.url || '/';
  if (url === '/healthz' && (incoming.method === 'GET' || incoming.method === 'HEAD')) {
    outgoing.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    outgoing.end(incoming.method === 'HEAD' ? undefined : JSON.stringify({ ok: true, service: 'classnote' }));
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
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    if (!response.body || incoming.method === 'HEAD') {
      outgoing.end();
      return;
    }
    const body = Readable.fromWeb(response.body);
    body.once('error', cause => {
      console.error('ClassNote response stream failed', cause?.stack || cause);
      outgoing.destroy(cause);
    });
    body.pipe(outgoing);
  } catch (cause) {
    console.error('ClassNote CloudRun request failed', randomUUID(), cause?.stack || cause);
    if (!outgoing.headersSent) outgoing.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    outgoing.end(JSON.stringify({ success: false, data: null, message: '服务器暂时无法处理该请求。' }));
  }
});

server.requestTimeout = 120_000;
server.headersTimeout = 125_000;
server.listen(port, '0.0.0.0', () => console.info(`ClassNote CloudRun listening on port ${port}.`));

async function shutdown(signal) {
  console.info(`ClassNote CloudRun received ${signal}.`);
  clearInterval(scheduler);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
process.on('SIGINT', () => { void shutdown('SIGINT'); });

function compileSql(source, values = []) {
  let sql = source
    .replace(/instr\(lower\(([a-z_][a-z0-9_]*)\),lower\(\?\)\)\s*>\s*0/gi, 'strpos(lower($1),lower(?)) > 0')
    .replace(/date NOT GLOB '\[0-9\]\[0-9\]\[0-9\]\[0-9\]-\[0-9\]\[0-9\]-\[0-9\]\[0-9\]'/gi, "date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'")
    .replace(/;\s*$/, '');
  let valueIndex = 0;
  let quote = null;
  let compiled = '';
  for (let index = 0; index < sql.length; index++) {
    const char = sql[index];
    if (quote) {
      compiled += char;
      if (char === quote && sql[index + 1] === quote) compiled += sql[++index];
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"') { quote = char; compiled += char; continue; }
    if (char === '?') {
      if (valueIndex >= values.length) throw new Error('SQL 参数数量不足。');
      compiled += toSqlLiteral(values[valueIndex++]);
      continue;
    }
    compiled += char;
  }
  if (valueIndex !== values.length) throw new Error('SQL 参数数量不匹配。');
  return compiled;
}

function toSqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('SQL 数字参数无效。');
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) value = value.toISOString();
  if (typeof value !== 'string' && !Buffer.isBuffer(value) && !(value instanceof Uint8Array)) value = JSON.stringify(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `decode('${Buffer.from(value).toString('base64')}', 'base64')`;
  const text = String(value);
  if (text.includes('\0')) throw new Error('SQL 字符串参数包含无效字符。');
  return `'${text.replaceAll("'", "''")}'`;
}

function appendReturningId(sql) {
  const match = sql.match(/^\s*INSERT\s+INTO\s+([a-z_]+)/i);
  const tablesWithId = new Set([
    'knowledge_entries', 'knowledge_versions', 'knowledge_drafts', 'scheduled_entries', 'system_logs', 'migration_history',
    'class_schedule', 'learning_tasks', 'classroom_announcements', 'class_schedule_specials', 'display_plans', 'display_scenarios', 'information_layouts', 'display_media_queue', 'whiteboard_snapshots', 'display_config_presets', 'display_config_history'
  ]);
  return match && tablesWithId.has(match[1].toLowerCase()) && !/\bRETURNING\b/i.test(sql)
    ? `${sql.replace(/;\s*$/, '')} RETURNING id`
    : sql;
}

function normalizeColumn(column, value) {
  if (value === null || value === undefined) return null;
  if (integerColumns.has(column) && typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  return value;
}
function normalizeRow(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, normalizeColumn(key, value)]));
}
