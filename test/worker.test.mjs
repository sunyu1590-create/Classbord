import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import worker from '../dist/server/index.js';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

class D1Statement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } };
  }
}

function makeD1(database) {
  return {
    prepare(sql) { return new D1Statement(database, sql); },
    async batch(statements) {
      const transaction = database.transaction(() => statements.map(statement => statement.run()));
      return transaction();
    }
  };
}

function makeR2() {
  const objects = new Map();
  return {
    async put(key, body, options = {}) {
      const text = String(body);
      objects.set(key, { body: text, metadata: options.customMetadata || {}, uploaded: new Date(), size: Buffer.byteLength(text) });
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      const bytes = new TextEncoder().encode(object.body);
      return { body: new Response(object.body).body, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), size: object.size };
    },
    async list({ prefix }) {
      return { objects: [...objects.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({
        key, size: value.size, uploaded: value.uploaded, customMetadata: value.metadata
      })), truncated: false };
    },
    async delete(key) { objects.delete(key); }
  };
}

test('ClassNote Worker API preserves publishing and data-management rules', async () => {
  const temporaryDir = await mkdtemp(path.join(tmpdir(), 'classnote-worker-test-'));
  const sqlite = new Database(path.join(temporaryDir, 'test.sqlite'));
  sqlite.pragma('foreign_keys = ON');
  const migration = (await readFile(new URL('../drizzle/0000_classnote_initial.sql', import.meta.url), 'utf8'))
    .replace(/--> statement-breakpoint/g, '');
  sqlite.exec(migration);
  sqlite.exec(await readFile(new URL('../drizzle/0001_display_queue.sql', import.meta.url), 'utf8'));
  const env = {
    DB: makeD1(sqlite),
    BUCKET: makeR2(),
    SESSION_SECRET: 'test-session-secret-0123456789abcdef-0123456789abcdef',
    BACKUP_RETENTION: '20'
  };
  const base = 'https://classnote.test';

  async function call(route, { method = 'GET', body, cookie, csrf } = {}) {
    const headers = new Headers();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (cookie) headers.set('Cookie', cookie);
    if (csrf) headers.set('X-CSRF-Token', csrf);
    const request = new Request(`${base}${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const response = await worker.fetch(request, env);
    const text = await response.text();
    const isJson = response.headers.get('Content-Type')?.includes('json');
    return { response, text, result: isJson ? JSON.parse(text) : null };
  }

  try {
    let result = await call('/');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /教室大屏/);
    result = await call('/admin.html');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /管理工作台/);

    result = await call('/api/admin/session');
    const csrf = result.result.data.csrf_token;
    const cookie = result.response.headers.get('Set-Cookie').split(';')[0];
    assert.match(result.response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Strict; Secure/);
    assert.equal((await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'No token', content: 'x' }
    })).response.status, 403);
    assert.equal((await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-02-30', title: '', content: 'x' }, cookie, csrf
    })).response.status, 400);

    result = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'Fractions', content: 'A published note.' }, cookie, csrf
    });
    assert.equal(result.response.status, 201);
    const entryId = result.result.data.id;
    result = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'Duplicate', content: 'Must not replace.' }, cookie, csrf
    });
    assert.equal(result.response.status, 409);
    assert.equal(result.result.data.existing_entry.id, entryId);
    assert.equal(result.result.data.edit_path, `/admin.html?edit=${entryId}`);

    result = await call('/api/admin/queue', { method: 'PUT', body: { ids: [entryId] }, cookie, csrf });
    assert.equal(result.response.status, 200);
    result = await call('/api/queue');
    assert.deepEqual(result.result.data.map(item => item.id), [entryId]);
    assert.equal((await call('/api/admin/queue', { method: 'PUT', body: { ids: [999999] }, cookie, csrf })).response.status, 400);
    assert.equal((await call('/api/admin/queue', { method: 'PUT', body: { ids: [] } })).response.status, 403);

    await call('/api/admin/drafts/2026-10-02', {
      method: 'PUT', body: { title: 'Private draft', content: 'Not public.' }, cookie, csrf
    });
    result = await call('/api/knowledge');
    assert.deepEqual(result.result.data.map(entry => entry.id), [entryId]);

    await call(`/api/admin/entries/${entryId}`, {
      method: 'PUT', body: { date: '2026-10-01', title: 'Fractions revised', content: 'A new version.' }, cookie, csrf
    });
    result = await call(`/api/admin/entries/${entryId}/versions`);
    assert.equal(result.result.data.length, 2);
    const original = result.result.data.find(version => version.version_number === 1);
    result = await call(`/api/admin/entries/${entryId}/versions/${original.id}/restore`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.result.data.version, 3);

    await call(`/api/admin/entries/${entryId}`, { method: 'DELETE', body: {}, cookie, csrf });
    result = await call('/api/knowledge');
    assert.deepEqual(result.result.data, []);
    result = await call('/api/queue');
    assert.deepEqual(result.result.data, []);
    result = await call('/api/admin/trash');
    assert.equal(result.result.data[0].id, entryId);
    await call(`/api/admin/trash/${entryId}/restore`, { method: 'POST', body: {}, cookie, csrf });
    result = await call('/api/knowledge');
    assert.equal(result.result.data[0].id, entryId);
    result = await call('/api/queue');
    assert.equal(result.result.data[0].id, entryId);

    result = await call('/api/admin/import', {
      method: 'POST', cookie, csrf,
      body: { format: 'json', text: JSON.stringify([
        { date: '2026-10-04', title: 'Imported', content: 'Valid record.' },
        { date: '2026-10-04', title: 'Duplicate import', content: 'Skipped.' },
        { date: '2026-02-30', title: 'Invalid', content: 'Skipped.' }
      ]) }
    });
    assert.equal(result.result.data.imported, 1);
    assert.equal(result.result.data.skipped, 2);
    assert.equal(result.result.data.conflicts.length, 1);

    result = await call('/api/admin/backups', { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 201);
    const filename = result.result.data.filename;
    await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-05', title: 'After snapshot', content: 'Should roll back.' }, cookie, csrf
    });
    result = await call(`/api/admin/backups/${encodeURIComponent(filename)}/restore`, {
      method: 'POST', body: { confirm: true }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.pre_restore_backup, true);
    result = await call('/api/knowledge');
    assert.equal(result.result.data.some(entry => entry.date === '2026-10-05'), false);
    result = await call('/api/admin/backups');
    assert.equal(result.result.data.filter(backup => backup.kind === 'pre-restore').length, 1);
    result = await call('/api/admin/integrity');
    assert.equal(result.result.data.integrity, 'ok');
    assert.equal(result.result.data.foreign_key_violations, 0);
  } finally {
    sqlite.close();
    await rm(temporaryDir, { recursive: true, force: true });
  }
});
