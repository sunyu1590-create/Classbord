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
      const bytes = body instanceof Uint8Array ? body : new TextEncoder().encode(String(body));
      objects.set(key, { bytes, metadata: options.customMetadata || {}, httpMetadata: options.httpMetadata || {}, uploaded: new Date(), size: bytes.byteLength });
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      const bytes = object.bytes;
      return { body: new Response(bytes).body, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), size: object.size, httpMetadata: object.httpMetadata, customMetadata: object.metadata };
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
  sqlite.exec((await readFile(new URL('../drizzle/0002_scheduled_entries.sql', import.meta.url), 'utf8')).replace(/--> statement-breakpoint/g, ''));
  sqlite.exec(await readFile(new URL('../drizzle/0003_display_remote_control.sql', import.meta.url), 'utf8'));
  const env = {
    DB: makeD1(sqlite),
    BUCKET: makeR2(),
    SESSION_SECRET: 'test-session-secret-0123456789abcdef-0123456789abcdef',
    BACKUP_RETENTION: '20'
  };
  const base = 'https://classnote.test';

  async function call(route, { method = 'GET', body, raw, type, cookie, csrf, range, origin } = {}) {
    const headers = new Headers();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (raw !== undefined) headers.set('Content-Type', type);
    if (cookie) headers.set('Cookie', cookie);
    if (csrf) headers.set('X-CSRF-Token', csrf);
    if (range) headers.set('Range', range);
    if (origin) headers.set('Origin', origin);
    const request = new Request(`${base}${route}`, {
      method,
      headers,
      body: raw === undefined ? body === undefined ? undefined : JSON.stringify(body) : raw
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
    assert.match(result.response.headers.get('Content-Security-Policy'), /style-src-attr 'unsafe-inline'/);
    result = await call('/admin.html');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /管理工作台/);
    assert.match(result.text, /markdown-renderer\.js/);
    assert.match(result.text, /katex\.min\.css/);
    result = await call('/assets/markdown-renderer.js');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /math_block/);
    const fontResponse = await worker.fetch(new Request(`${base}/vendor/katex/fonts/KaTeX_Main-Regular.woff2`), env);
    assert.equal(fontResponse.status, 200);
    assert.equal(fontResponse.headers.get('Content-Type'), 'font/woff2');
    assert.deepEqual([...new Uint8Array(await fontResponse.arrayBuffer()).slice(0, 4)], [119, 79, 70, 50]);

    result = await call('/api/admin/session');
    const csrf = result.result.data.csrf_token;
    const cookie = result.response.headers.get('Set-Cookie').split(';')[0];
    assert.match(result.response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Strict; Secure/);
    result = await call('/api/display/state');
    assert.equal(result.result.data.settings.mode, 'standard');
    assert.equal(result.result.data.control.source, 'history');
    assert.equal((await call('/api/admin/display/settings', { method: 'PUT', body: { settings: { mode: 'immersive' } } })).response.status, 403);
    result = await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { mode: 'immersive', theme: 'light', title_size: 64, library_visible: false } }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.mode, 'immersive');
    assert.equal(result.result.data.settings.title_size, 64);
    assert.equal((await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { body_size: 100 } }, cookie, csrf
    })).response.status, 400);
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

    const extraEntries = [];
    for (const [date, title] of [['2026-10-02', 'Pagination two'], ['2026-10-03', 'Pagination three']]) {
      const created = await call('/api/admin/entries', { method: 'POST', body: { date, title, content: 'Page test.' }, cookie, csrf });
      assert.equal(created.response.status, 201);
      extraEntries.push(created.result.data.id);
    }
    const pageOne = await call('/api/admin/entries?limit=1&offset=0');
    const pageTwo = await call('/api/admin/entries?limit=1&offset=1');
    assert.equal(pageOne.result.data.length, 1);
    assert.equal(pageTwo.result.data.length, 1);
    assert.notEqual(pageOne.result.data[0].id, pageTwo.result.data[0].id);
    assert.equal((await call('/api/admin/entries?limit=101')).response.status, 400);
    for (const extraId of extraEntries) await call(`/api/admin/entries/${extraId}`, { method: 'DELETE', cookie, csrf });

    result = await call('/api/admin/queue', { method: 'PUT', body: { ids: [entryId] }, cookie, csrf });
    assert.equal(result.response.status, 200);
    result = await call('/api/queue');
    assert.deepEqual(result.result.data.map(item => item.id), [entryId]);
    result = await call('/api/admin/display/control', {
      method: 'PUT', body: { source: 'queue', entry_id: entryId, page: 2 }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.control.page, 2);
    result = await call('/api/display/state');
    assert.equal(result.result.data.control.entry_id, entryId);
    assert.equal(result.result.data.control.source, 'queue');
    assert.equal((await call('/api/admin/display/control', { method: 'PUT', body: { entry_id: 999999 } })).response.status, 403);
    assert.equal((await call('/api/display/heartbeat', {
      method: 'POST', body: { terminal_id: 'test-screen-terminal-0001', entry_id: entryId, page: 2, mode: 'immersive', kind: 'screen' }, origin: 'https://attacker.test'
    })).response.status, 403);
    await call('/api/display/heartbeat', {
      method: 'POST', body: { terminal_id: 'test-screen-terminal-0001', entry_id: entryId, page: 2, mode: 'immersive', kind: 'screen' }
    });
    result = await call('/api/admin/display/status');
    assert.equal(result.result.data.online, true);
    assert.equal(result.result.data.entry_id, entryId);
    await call('/api/display/heartbeat', {
      method: 'POST', body: { terminal_id: 'test-preview-terminal-0001', entry_id: entryId, page: 1, mode: 'standard', kind: 'preview' }
    });
    result = await call('/api/admin/display/status');
    assert.equal(result.result.data.mode, 'immersive');
    assert.equal((await call('/api/admin/queue', { method: 'PUT', body: { ids: [999999] }, cookie, csrf })).response.status, 400);
    assert.equal((await call('/api/admin/queue', { method: 'PUT', body: { ids: [] } })).response.status, 403);

    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]);
    assert.equal((await call('/api/admin/media', { method: 'POST', raw: png, type: 'image/png' })).response.status, 403);
    result = await call('/api/admin/media', { method: 'POST', raw: png, type: 'image/png', cookie, csrf });
    assert.equal(result.response.status, 201);
    const imageUrl = result.result.data.url;
    result = await call(imageUrl);
    assert.equal(result.response.headers.get('Content-Type'), 'image/png');
    assert.equal(Buffer.from(result.text).length > 0, true);
    result = await call(imageUrl, { range: 'bytes=0-3' });
    assert.equal(result.response.status, 206);
    assert.equal(result.response.headers.get('Content-Range'), 'bytes 0-3/10');
    assert.equal((await call('/api/admin/media', { method: 'POST', raw: new TextEncoder().encode('<svg>'), type: 'image/svg+xml', cookie, csrf })).response.status, 400);
    const mp4 = Uint8Array.from([0, 0, 0, 12, 102, 116, 121, 112, 105, 115, 111, 109]);
    result = await call('/api/admin/media', { method: 'POST', raw: mp4, type: 'video/mp4', cookie, csrf });
    assert.equal(result.response.status, 201);
    result = await call(result.result.data.url, { range: 'bytes=4-7' });
    assert.equal(result.response.status, 206);
    assert.equal(result.response.headers.get('Content-Type'), 'video/mp4');

    const publishAt = new Date(Date.now() + 60000).toISOString();
    assert.equal((await call('/api/admin/scheduled', { method: 'POST', body: { date: '2026-11-15', title: 'Scheduled', content: 'Later', publish_at: publishAt } })).response.status, 403);
    result = await call('/api/admin/scheduled', { method: 'POST', body: { date: '2026-11-15', title: 'Scheduled', content: 'Later', publish_at: publishAt }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const scheduleId = result.result.data.id;
    result = await call(`/api/admin/scheduled/${scheduleId}`, { method: 'PUT', body: { date: '2026-11-15', title: 'Updated schedule', content: 'Later', publish_at: publishAt }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal((await call('/api/knowledge')).result.data.some(entry => entry.date === '2026-11-15'), false);
    assert.equal((await call('/api/admin/scheduled', { method: 'POST', body: { date: '2026-11-15', title: '', content: 'Duplicate', publish_at: publishAt }, cookie, csrf })).response.status, 409);
    sqlite.prepare('UPDATE scheduled_entries SET publish_at=? WHERE id=?').run('2020-01-01T00:00:00.000Z', scheduleId);
    result = await call('/api/knowledge');
    assert.equal(result.result.data.some(entry => entry.date === '2026-11-15'), true);
    assert.equal((await call('/api/admin/scheduled')).result.data.some(entry => entry.id === scheduleId), false);
    const scheduledEntryId = sqlite.prepare('SELECT id FROM knowledge_entries WHERE date=?').get('2026-11-15').id;
    await call(`/api/admin/entries/${scheduledEntryId}`, { method: 'DELETE', cookie, csrf });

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
