import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { applyLocalMigrations, loadLocalMigrations } from '../scripts/local-db-schema.mjs';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const localMigrations = await loadLocalMigrations();

class D1Statement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() {
    const r = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } };
  }
}

function makeD1(database, registry = new Map()) {
  const adapter = {
    prepare(sql) { return new D1Statement(database, sql); },
    async batch(statements) { return database.transaction(() => statements.map(s => s.run()))(); }
  };
  adapter.forClass = classId => {
    if (classId === 'default') return adapter;
    if (!registry.has(classId)) {
      const t = new Database(':memory:');
      applyLocalMigrations(t, localMigrations);
      registry.set(classId, { database: t, adapter: makeD1(t) });
    }
    return registry.get(classId).adapter;
  };
  adapter.closeAll = () => { for (const v of registry.values()) v.database.close(); registry.clear(); };
  return adapter;
}

function createEnv() {
  const database = new Database(':memory:');
  applyLocalMigrations(database, localMigrations);
  const DB = makeD1(database);
  const SESSION_SECRET = 'v5-test-session-secret-0123456789abcdef-0123456789abcdef';
  const adminPassword = 'V5TestPassword2026!';
  const salt = Buffer.from('0123456789abcdef');
  const digest = pbkdf2Sync(`${adminPassword}\0${SESSION_SECRET}`, salt, 210000, 32, 'sha256').toString('base64url');
  const bucketMap = new Map();
  const env = {
    DB,
    SESSION_SECRET,
    ADMIN_PASSWORD_HASH: `pbkdf2-sha256$210000$${salt.toString('base64url')}$${digest}`,
    BUCKET: {
      async put(k, body, opts) { bucketMap.set(k, { body, opts }); },
      async get(k) { return bucketMap.get(k) || null; },
      async list() { return { objects: [], truncated: false }; },
      async delete(k) { bucketMap.delete(k); }
    }
  };
  return { database, env, adminPassword, close() { DB.closeAll(); database.close(); } };
}

async function login(env, password) {
  const res = await worker.fetch(new Request('https://classnote.test/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://classnote.test' },
    body: JSON.stringify({ password })
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
  return { cookie, csrf: body.data?.csrf_token || '' };
}

async function api(env, auth, path, { method = 'GET', body, headers = {} } = {}) {
  const reqHeaders = {
    Origin: 'https://classnote.test',
    ...(auth?.cookie ? { Cookie: auth.cookie } : {}),
    ...(auth?.csrf ? { 'X-CSRF-Token': auth.csrf } : {}),
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers
  };
  const res = await worker.fetch(new Request(`https://classnote.test${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined
  }), env);
  const envBody = await res.json();
  return { status: res.status, data: envBody?.data ?? envBody };
}

test('Classroom Suite v5: Exams, Daily Board (Duty/Countdowns/Points), Quick QR Upload, Temp Interruption & Eye-Care isolation', async () => {
  const ctx = createEnv();
  try {
    const auth = await login(ctx.env, ctx.adminPassword);

    // 1. Exam Focus Mode lifecycle
    const exam = await api(ctx.env, auth, '/api/admin/exams', {
      method: 'POST',
      body: { title: '高一数学期中考试', subject: '数学', start_time: '08:00', end_time: '10:00', reminder_minutes: 15, lock_screen: true }
    });
    assert.equal(exam.status, 201);
    const startExam = await api(ctx.env, auth, `/api/admin/exams/${exam.data.id}/start`, { method: 'POST', body: {} });
    assert.equal(startExam.status, 200);
    assert.equal(startExam.data.status, 'active');

    // 2. Duty Roster + Rotation
    const d1 = await api(ctx.env, auth, '/api/admin/duty', { method: 'POST', body: { group_name: '第一组', members: '张三, 李四, 王五', note: '擦黑板' } });
    const d2 = await api(ctx.env, auth, '/api/admin/duty', { method: 'POST', body: { group_name: '第二组', members: '赵六, 钱七', note: '整理讲台' } });
    assert.equal(d1.status, 201);
    assert.equal(d2.status, 201);
    const rotated = await api(ctx.env, auth, '/api/admin/duty/rotate', { method: 'POST', body: {} });
    assert.equal(rotated.status, 200);
    assert.equal(rotated.data.group_name, '第二组');

    // 3. Countdowns & Group Points
    const cd = await api(ctx.env, auth, '/api/admin/countdowns', { method: 'POST', body: { title: '期末考试', target_date: '2027-01-15', color: '#ff9f0a', pinned: true } });
    assert.equal(cd.status, 201);
    const pt = await api(ctx.env, auth, '/api/admin/points', { method: 'POST', body: { name: '飞跃小组', score: 20 } });
    assert.equal(pt.status, 201);
    const ptAdj = await api(ctx.env, auth, `/api/admin/points/${pt.data.id}/adjust`, { method: 'POST', body: { delta: 5 } });
    assert.equal(ptAdj.data.score, 25);

    // 4. Quick QR Upload token + public photo upload + admin whiteboard approve
    const tokRes = await api(ctx.env, null, '/api/display/quick-upload/token', { method: 'POST', body: { ttl_minutes: 15 } });
    assert.equal(tokRes.status, 201);
    assert.ok(tokRes.data.token);
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const upRes = await api(ctx.env, null, `/api/public/quick-upload/${tokRes.data.token}`, {
      method: 'POST',
      body: { data_url: tinyPng, filename: '数学错题1.png', send_to_whiteboard: true }
    });
    assert.equal(upRes.status, 201);
    assert.ok(upRes.data.media_id);

    // 5. Temporary Interruption with Auto-Restore
    const intr = await api(ctx.env, auth, '/api/admin/display/interrupt', {
      method: 'POST',
      body: { type: 'notice', title: '10分钟后操场集合', content: '请携带校服与水杯', duration_seconds: 180, auto_restore: true }
    });
    assert.equal(intr.status, 201);
    assert.equal(intr.data.auto_restore, true);

    // 6. Verify unified /api/display/classroom-suite snapshot
    const suite = await api(ctx.env, null, '/api/display/classroom-suite');
    assert.equal(suite.status, 200);
    assert.equal(suite.data.active_exam.title, '高一数学期中考试');
    assert.equal(suite.data.active_duty.group_name, '第二组');
    assert.equal(suite.data.countdowns[0].title, '期末考试');
    assert.equal(suite.data.group_points[0].score, 25);
    assert.equal(suite.data.recent_quick_uploads.length, 1);
    assert.equal(suite.data.active_interruption.title, '10分钟后操场集合');

    // End exam & interruption cleanly
    await api(ctx.env, auth, `/api/admin/exams/${exam.data.id}/end`, { method: 'POST', body: {} });
    await api(ctx.env, auth, '/api/admin/display/interrupt/end', { method: 'POST', body: {} });
    const suiteAfter = await api(ctx.env, null, '/api/display/classroom-suite');
    assert.equal(suiteAfter.data.active_exam, null);
    assert.equal(suiteAfter.data.active_interruption, null);

    // 7. Independent Eye-Care config isolation between Classic OS and Display OS
    const classicEc = await api(ctx.env, auth, '/api/admin/display/settings', {
      method: 'PUT',
      body: { settings: { eyecare: { enabled: true, warm_filter_percent: 30, dim_percent: 20, pixel_shift_enabled: true } } }
    });
    assert.equal(classicEc.status, 200);
    assert.equal(classicEc.data.settings.eyecare.warm_filter_percent, 30);

    const dosBefore = await api(ctx.env, auth, '/api/admin/display-os/config');
    assert.equal(dosBefore.data.settings.eyecare.enabled, false, 'Classic eyecare must not bleed into Display OS');
    const dosNext = structuredClone(dosBefore.data.settings);
    dosNext.eyecare = { enabled: true, warm_filter_percent: 15, dim_percent: 10, pixel_shift_enabled: false, sleep_enabled: true, sleep_start: '22:00', sleep_end: '06:30' };
    const dosEc = await api(ctx.env, auth, '/api/admin/display-os/config', {
      method: 'PUT',
      body: { settings: dosNext, base_revision: dosBefore.data.revision }
    });
    assert.equal(dosEc.status, 200);
    assert.equal(dosEc.data.settings.eyecare.warm_filter_percent, 15);
    assert.equal(dosEc.data.settings.eyecare.sleep_enabled, true);

    // 8. Fleet tags & batch action
    const tagRes = await api(ctx.env, auth, '/api/admin/devices/test_terminal_0001/tags', {
      method: 'PUT',
      body: { tags: ['高一年级', '3楼'] }
    });
    assert.equal(tagRes.status, 200);
    assert.deepEqual(tagRes.data.tags, ['高一年级', '3楼']);

    const batchRes = await api(ctx.env, auth, '/api/admin/devices/batch-action', {
      method: 'POST',
      body: { terminal_ids: ['test_terminal_0001'], action: 'urgent_notice', payload: { title: '全校紧急通知', duration_seconds: 120 } }
    });
    assert.equal(batchRes.status, 200);
    assert.equal(batchRes.data.ok_count, 1);
  } finally {
    ctx.close();
  }
});
