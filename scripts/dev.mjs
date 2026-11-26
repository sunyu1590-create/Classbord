import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import worker from '../dist/server/index.js';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const temporaryDir = await mkdtemp(path.join(tmpdir(), 'classnote-site-preview-'));
const sqlite = new Database(path.join(temporaryDir, 'preview.sqlite'));
sqlite.exec((await readFile(new URL('../drizzle/0000_classnote_initial.sql', import.meta.url), 'utf8')).replace(/--> statement-breakpoint/g, ''));
sqlite.exec(await readFile(new URL('../drizzle/0001_display_queue.sql', import.meta.url), 'utf8'));
sqlite.exec((await readFile(new URL('../drizzle/0002_scheduled_entries.sql', import.meta.url), 'utf8')).replace(/--> statement-breakpoint/g, ''));
sqlite.exec(await readFile(new URL('../drizzle/0003_display_remote_control.sql', import.meta.url), 'utf8'));
sqlite.pragma('foreign_keys = ON');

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

const DB = {
  prepare(sql) { return new D1Statement(sql); },
  async batch(statements) {
    const transaction = sqlite.transaction(() => statements.map(statement => statement.run()));
    return transaction();
  }
};

const localObjects = new Map();
const BUCKET = {
  async put(key, body, options = {}) {
    const text = String(body);
    localObjects.set(key, { body: text, metadata: options.customMetadata || {}, uploaded: new Date(), size: Buffer.byteLength(text) });
  },
  async get(key) {
    const object = localObjects.get(key);
    if (!object) return null;
    return { body: new Response(object.body).body, arrayBuffer: async () => Buffer.from(object.body), size: object.size };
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
    sqlite.close();
    await rm(temporaryDir, { recursive: true, force: true });
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.listen(port, host, () => console.log(`ClassNote Site preview listening on http://${host}:${port}`));
