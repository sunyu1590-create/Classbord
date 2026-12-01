import { createServer } from 'node:http';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import worker from '../dist/server/index.js';
import { applyLocalMigrations, loadLocalMigrations } from './local-db-schema.mjs';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const temporaryDir = await mkdtemp(path.join(tmpdir(), 'classnote-site-preview-'));
const sqlite = new Database(path.join(temporaryDir, 'preview.sqlite'));
const localMigrations = await loadLocalMigrations();
applyLocalMigrations(sqlite, localMigrations);

class D1Statement {
  constructor(sql) { this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  first() { return sqlite.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: sqlite.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = sqlite.prepare(this.sql).run(...this.values);
    return { meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } };
  }
}

function makeLocalDb(database, tenantRegistry = null) {
  const adapter = {
    prepare(sql) { return new D1Statement(sql); },
    async batch(statements) {
      const transaction = database.transaction(() => statements.map(statement => statement.run()));
      return transaction();
    }
  };
  if (tenantRegistry) {
    adapter.forClass = classId => {
      if (classId === 'default') return adapter;
      if (!tenantRegistry.has(classId)) {
        const tenantDb = new Database(':memory:');
        applyLocalMigrations(tenantDb, localMigrations);
        tenantRegistry.set(classId, { database: tenantDb, adapter: makeLocalDb(tenantDb) });
      }
      return tenantRegistry.get(classId).adapter;
    };
    adapter.closeAll = () => { for (const value of tenantRegistry.values()) value.database.close(); tenantRegistry.clear(); };
  }
  return adapter;
}
const tenantRegistry = new Map();
const DB = makeLocalDb(sqlite, tenantRegistry);

const localObjects = new Map();
const BUCKET = {
  async put(key, body, options = {}) {
    const bytes = Buffer.isBuffer(body) ? Buffer.from(body) : body instanceof Uint8Array ? Buffer.from(body) : Buffer.from(String(body));
    localObjects.set(key, { body: bytes, metadata: options.customMetadata || {}, httpMetadata: options.httpMetadata || {}, uploaded: new Date(), size: bytes.byteLength });
  },
  async get(key) {
    const object = localObjects.get(key);
    if (!object) return null;
    return { body: new Response(object.body).body, arrayBuffer: async () => Buffer.from(object.body), size: object.size, httpMetadata: object.httpMetadata, customMetadata: object.metadata };
  },
  async list({ prefix }) {
    return { objects: [...localObjects.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, object]) => ({
      key, size: object.size, uploaded: object.uploaded, customMetadata: object.metadata
    })), truncated: false };
  },
  async delete(key) { localObjects.delete(key); }
};

const env = {
  DB, BUCKET,
  SESSION_SECRET: 'local-preview-session-secret-0123456789abcdef-0123456789abcdef',
  BACKUP_RETENTION: '20'
};
if (process.env.ADMIN_PASSWORD_HASH) env.ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;
else {
  const localPassword = process.env.ADMIN_PASSWORD || randomBytes(24).toString('base64url');
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(`${localPassword}\0${env.SESSION_SECRET}`, salt, 210000, 32, 'sha256').toString('base64url');
  env.ADMIN_PASSWORD_HASH = `pbkdf2-sha256$210000$${salt.toString('base64url')}$${digest}`;
  if (!process.env.ADMIN_PASSWORD) {
    const passwordPath = path.join(temporaryDir, 'admin-password.txt');
    await writeFile(passwordPath, `${localPassword}\n`, { mode: 0o600, flag: 'wx' });
    console.log(`Local-only preview password saved with owner-only access: ${passwordPath}`);
  }
}
const port = Number.parseInt(process.env.PORT || '4173', 10);
const host = process.env.HOST || '0.0.0.0';

const server = createServer(async (incoming, outgoing) => {
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) for (const item of value) headers.append(key, item);
      else if (value !== undefined) headers.set(key, value);
    }
    const protocol = incoming.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const request = new Request(`${protocol}://${incoming.headers.host || `localhost:${port}`}${incoming.url || '/'}`, {
      method: incoming.method,
      headers,
      ...(incoming.method === 'GET' || incoming.method === 'HEAD' ? {} : { body: incoming, duplex: 'half' })
    });
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (cause) {
    console.error(cause);
    outgoing.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    outgoing.end('Preview server error');
  }
});

async function shutdown() {
  server.close(async () => {
    DB.closeAll();
    sqlite.close();
    await rm(temporaryDir, { recursive: true, force: true });
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.listen(port, host, () => console.log(`ClassNote Site preview listening on http://${host}:${port}`));
