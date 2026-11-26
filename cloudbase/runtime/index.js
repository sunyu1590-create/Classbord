import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import CloudBase from '@cloudbase/manager-node';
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

const secretId = process.env.TENCENTCLOUD_SECRETID;
const secretKey = process.env.TENCENTCLOUD_SECRETKEY;
if (!secretId || !secretKey) throw new Error('CloudBase Run Tencent Cloud credentials are unavailable.');

const cloudbase = new CloudBase({
  secretId,
  secretKey,
  token: process.env.TENCENTCLOUD_SESSIONTOKEN || process.env.TENCENTCLOUD_TOKEN,
  envId,
  region
});

const db = new PostgresD1Adapter(cloudbase.database, envId);
const bucket = new CloudBaseStorageAdapter({ storage: cloudbase.storage, envId, bucketId, accessToken: storageKey });
const env = {
  DB: db,
  BUCKET: bucket,
  SESSION_SECRET: sessionSecret,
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
    await runScheduleTick();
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

class PostgresD1Adapter {
  constructor(database, environmentId) {
    this.database = database;
    this.environmentId = environmentId;
  }

  prepare(sql) { return new PostgresD1Statement(this, sql); }

  async execute(sql) {
    const result = await this.database.executePGSql({ Sql: sql, EnvId: this.environmentId });
    const columns = Array.isArray(result.Columns) ? result.Columns : [];
    const rows = (Array.isArray(result.Rows) ? result.Rows : []).map(row => {
      const values = typeof row === 'string' ? JSON.parse(row) : row;
      if (values && !Array.isArray(values) && typeof values === 'object') return normalizeRow(values);
      return Object.fromEntries(columns.map((column, index) => [column, normalizeColumn(column, values?.[index])]));
    });
    return { rows, affectedRows: Number(result.AffectedRows || 0) };
  }

  async batch(statements) {
    if (!Array.isArray(statements) || statements.length === 0) return [];
    const queries = statements.map(statement => compileSql(statement.sql, statement.values));
    const result = await this.execute(`BEGIN;\n${queries.join(';\n')};\nCOMMIT`);
    return [{ meta: { changes: result.affectedRows } }];
  }

  async resetSequences() {
    const tables = ['knowledge_entries', 'knowledge_versions', 'knowledge_drafts', 'scheduled_entries', 'system_logs', 'migration_history'];
    for (const table of tables) {
      await this.execute(`SELECT setval(pg_get_serial_sequence('public.${table}', 'id'),\n` +
        ` GREATEST(COALESCE((SELECT MAX(id) FROM public.${table}), 1), 1),\n` +
        ` EXISTS(SELECT 1 FROM public.${table}))`);
    }
  }
}

class PostgresD1Statement {
  constructor(adapter, sql) {
    this.adapter = adapter;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) { this.values = values; return this; }
  async first() { return (await this.adapter.execute(compileSql(this.sql, this.values))).rows[0] || null; }
  async all() { return { results: (await this.adapter.execute(compileSql(this.sql, this.values))).rows }; }

  async run() {
    const sql = appendReturningId(this.sql);
    const result = await this.adapter.execute(compileSql(sql, this.values));
    const inserted = result.rows[0]?.id;
    return { meta: { changes: result.affectedRows || result.rows.length, last_row_id: inserted === undefined ? undefined : Number(inserted) } };
  }
}

class CloudBaseStorageAdapter {
  constructor({ storage, envId: environmentId, bucketId: bucket, accessToken }) {
    this.storage = storage;
    this.envId = environmentId;
    this.bucketId = bucket;
    this.accessToken = accessToken;
  }

  async put(key, body, options = {}) {
    const bytes = typeof body === 'string' ? Buffer.from(body) : Buffer.from(body);
    await this.retry(() => this.storage.uploadObject({
      bucketId: this.bucketId,
      objectName: key,
      body: bytes,
      contentType: options.httpMetadata?.contentType || 'application/octet-stream',
      contentLength: bytes.length,
      cacheControl: options.httpMetadata?.cacheControl || 'private, no-store',
      metadata: options.customMetadata,
      upsert: true,
      accessToken: this.accessToken,
      envId: this.envId
    }));
  }

  async get(key) {
    let response;
    try {
      response = await this.storage.downloadObject({ bucketId: this.bucketId, objectName: key, accessToken: this.accessToken, envId: this.envId });
    } catch (cause) {
      if (String(cause?.code || '').includes('404') || /HTTP_404|not found/i.test(String(cause?.message))) return null;
      throw cause;
    }
    const headers = response.headers || {};
    const nodeBody = response.body;
    const body = nodeBody ? Readable.toWeb(nodeBody) : null;
    return {
      body,
      arrayBuffer: async () => {
        const chunks = [];
        for await (const chunk of nodeBody || []) chunks.push(Buffer.from(chunk));
        const bytes = Buffer.concat(chunks);
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      },
      size: Number(headers['content-length'] || 0),
      httpMetadata: { contentType: headers['content-type'] || '' },
      customMetadata: {}
    };
  }

  async list({ prefix = '', cursor, limit = 1000 }) {
    const page = await this.retry(() => this.storage.listObjects({
      bucketId: this.bucketId,
      prefix,
      cursor,
      limit: Math.max(1, Math.min(1000, limit)),
      withDelimiter: false,
      sortBy: { column: 'name', order: 'asc' },
      accessToken: this.accessToken,
      envId: this.envId
    }));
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
    try {
      await this.retry(() => this.storage.deleteObject({ bucketId: this.bucketId, objectName: key, accessToken: this.accessToken, envId: this.envId }));
    } catch (cause) {
      if (String(cause?.code || '').includes('404') || /HTTP_404|not found/i.test(String(cause?.message))) return;
      throw cause;
    }
  }

  async retry(operation) {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await operation();
      } catch (cause) {
        lastError = cause;
        if (attempt === 2) throw cause;
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
    throw lastError || new Error('CloudBase Storage request failed.');
  }
}

function compileSql(source, values = []) {
  let sql = source
    .replaceAll('instr(lower(title),lower(?)) > 0', 'strpos(lower(title),lower(?)) > 0')
    .replaceAll('instr(lower(content),lower(?)) > 0', 'strpos(lower(content),lower(?)) > 0')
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
  const tablesWithId = new Set(['knowledge_entries', 'knowledge_versions', 'knowledge_drafts', 'scheduled_entries', 'system_logs', 'migration_history']);
  return match && tablesWithId.has(match[1].toLowerCase()) && !/\bRETURNING\b/i.test(sql)
    ? `${sql.replace(/;\s*$/, '')} RETURNING id`
    : sql;
}

const integerColumns = new Set(['id', 'entry_id', 'version_number', 'position', 'count', 'imported_count', 'skipped_count', 'size']);
function normalizeColumn(column, value) {
  if (value === null || value === undefined) return null;
  if (integerColumns.has(column) && typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  return value;
}
function normalizeRow(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, normalizeColumn(key, value)]));
}
