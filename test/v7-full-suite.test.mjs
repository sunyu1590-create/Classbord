import test from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';
import worker from '../dist/server/index.js';
import { loadLocalMigrations, applyLocalMigrations } from '../scripts/local-db-schema.mjs';

function createD1Adapter(sqlite) {
  function bindStmt(sql, params = []) {
    return {
      bind(...args) { return bindStmt(sql, args); },
      async first() { return sqlite.prepare(sql).get(...params) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...params) }; },
      async run() {
        const info = sqlite.prepare(sql).run(...params);
        return { meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid || 0) } };
      }
    };
  }
  return {
    forClass() { return this; },
    prepare(sql) { return bindStmt(sql); },
    async batch(stmts) {
      const results = [];
      for (const s of stmts) results.push(await s.run());
      return results;
    }
  };
}

function createMemoryBucket() {
  const store = new Map();
  return {
    async put(key, value, opts = {}) {
      const buf = value instanceof Uint8Array ? value : new Uint8Array(await new Response(value).arrayBuffer());
      store.set(key, { bytes: buf, httpMetadata: opts.httpMetadata || {}, customMetadata: opts.customMetadata || {} });
    },
    async get(key, opts = {}) {
      const item = store.get(key);
      if (!item) return null;
      let bytes = item.bytes;
      if (opts?.range) {
        const offset = opts.range.offset || 0;
        const length = opts.range.length ?? (bytes.byteLength - offset);
        bytes = bytes.subarray(offset, offset + length);
      }
      return {
        body: bytes,
        size: item.bytes.byteLength,
        httpMetadata: item.httpMetadata,
        customMetadata: item.customMetadata
      };
    },
    async delete(key) { store.delete(key); }
  };
}

function buildMinimalZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, text] of entries) {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(text);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, dataBytes);
    centralParts.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  const cdLen = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdLen, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdLen + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of localParts) { out.set(p, pos); pos += p.length; }
  for (const p of centralParts) { out.set(p, pos); pos += p.length; }
  out.set(eocd, pos);
  return out;
}

test('v7 Full Classroom Suite: Office viewers, archive, share bundle, remote control, homework, culture, automations, snapshots & backup/restore', async () => {
  const sqlite = new Database(':memory:');
  const migrations = await loadLocalMigrations();
  applyLocalMigrations(sqlite, migrations);

  const SESSION_SECRET = 'v7-test-session-secret-0123456789abcdef-0123456789abcdef';
  const salt = randomBytes(16);
  const digest = pbkdf2Sync('test-password-123' + '\0' + SESSION_SECRET, salt, 210000, 32, 'sha256').toString('base64url');
  const env = {
    DB: createD1Adapter(sqlite),
    BUCKET: createMemoryBucket(),
    SESSION_SECRET,
    ADMIN_PASSWORD_HASH: ['pbkdf2-sha256', '210000', salt.toString('base64url'), digest].join('$')
  };

  let cookie = '';
  let csrf = '';
  async function call(path, init = {}) {
    const headers = new Headers(init.headers || {});
    headers.set('Origin', 'https://classnote.test');
    if (cookie) headers.set('Cookie', cookie);
    if (csrf) headers.set('X-CSRF-Token', csrf);
    const res = await worker.fetch(new Request(`https://classnote.test${path}`, { ...init, headers }), env, { waitUntil() {} });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return res;
  }

  // 0. Login
  const loginRes = await call('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-password-123' })
  });
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  csrf = loginBody?.data?.csrf_token || loginBody?.csrf_token || '';

  // 1. Excel (.csv) & PowerPoint (.pptx) upload
  const csvForm = new FormData();
  csvForm.append('file', new Blob(['姓名,语文,数学,英语\n张明,92,98,95\n李华,88,94,91'], { type: 'text/csv' }), '期中成绩表.csv');
  const csvRes = await call('/api/admin/transfer/send', { method: 'POST', body: csvForm });
  assert.equal(csvRes.status, 201);
  const csvItem = (await csvRes.json()).data;
  assert.equal(csvItem.item_type, 'excel');

  const pptxBytes = buildMinimalZip([
    ['ppt/slides/slide1.xml', '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>牛顿第二定律专题复习</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>']
  ]);
  const pptForm = new FormData();
  pptForm.append('file', new Blob([pptxBytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), '物理专题.pptx');
  const pptRes = await call('/api/admin/transfer/send', { method: 'POST', body: pptForm });
  assert.equal(pptRes.status, 201);
  const pptItem = (await pptRes.json()).data;
  assert.equal(pptItem.item_type, 'ppt');

  assert.equal((await call(csvItem.file_url)).status, 200);
  assert.equal((await call(pptItem.file_url)).status, 200);

  // 2. Archive transfer item to Knowledge Base
  const archRes = await call(`/api/admin/transfer/items/${pptItem.id}/archive-knowledge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '物理专题课件归档' })
  });
  assert.equal(archRes.status, 201);
  const archData = (await archRes.json()).data;
  assert.ok(archData.entry_id > 0);

  // 3. Create Lesson Share Bundle & fetch publicly + verify /share HTML
  const bundleRes = await call('/api/admin/transfer/bundles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '本节课精选资料', item_ids: [csvItem.id, pptItem.id] })
  });
  assert.equal(bundleRes.status, 201);
  const bundle = (await bundleRes.json()).data;
  assert.ok(bundle.code);

  const pubShareRes = await call(`/api/public/share/${bundle.code}`);
  assert.equal(pubShareRes.status, 200);
  const pubShare = (await pubShareRes.json()).data;
  assert.equal(pubShare.items.length, 2);

  const sharePageRes = await call(`/share?code=${bundle.code}`);
  assert.equal(sharePageRes.status, 200);
  const shareHtml = await sharePageRes.text();
  assert.ok(shareHtml.includes('share-bundle.js'));

  // 4. Mobile Remote Control -> Display Suite -> Display Ack
  const tokRes = await call('/api/display/quick-upload/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl_minutes: 60 })
  });
  const token = (await tokRes.json()).data.token;
  const remRes = await call(`/api/public/transfer/${token}/remote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command_type: 'next_page' })
  });
  assert.equal(remRes.status, 201);

  // 5-10. Homework, Daily Quote, Marquee, Quick QR Card, Photo Wall, Automations, Runtime Prefs
  assert.equal((await call('/api/admin/homework', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: '数学', content: '完成导数专题 P18', pinned: true, due_label: '明早交' }) })).status, 201);
  assert.equal((await call('/api/admin/daily-quotes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category: '每日一言', content: '学而不思则罔，思而不学则殆。', author_or_answer: '论语' }) })).status, 201);
  assert.equal((await call('/api/admin/marquee', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '下午 4:30 全体同学操场集合参加升旗仪式', speed_seconds: 26 }) })).status, 201);
  assert.equal((await call('/api/admin/qr-cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: '英语听力问卷', content: 'https://classnote.test/survey', active: true }) })).status, 201);

  // Upload a whiteboard snapshot PNG first so we have a real media_id for photo wall
  const wbSnapRes = await call('/api/display/whiteboard/save-snapshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: '导数板书快照.png',
      data_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    })
  });
  assert.equal(wbSnapRes.status, 201);
  const wbSnap = (await wbSnapRes.json()).data;
  assert.equal(wbSnap.item_type, 'image');

  assert.equal((await call('/api/admin/photo-wall', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ media_id: wbSnap.media_id, caption: '高二(3)班运动会夺冠时刻' }) })).status, 201);
  assert.equal((await call('/api/admin/automations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '晚自习自动亮作业', trigger_time: '18:30', days: [1, 2, 3, 4, 5], action_type: 'homework_wall' }) })).status, 201);
  assert.equal((await call('/api/admin/runtime-prefs', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ week_parity: 'auto', watchdog_reload_hour: 3, marquee_enabled: true, daily_quote_enabled: true }) })).status, 200);

  // 11. Verify Display Suite payload contains all v7 modules
  const suiteRes = await call('/api/display/classroom-suite');
  assert.equal(suiteRes.status, 200);
  const suite = (await suiteRes.json()).data;
  assert.equal(suite.homework.length, 1);
  assert.ok(suite.daily_quote?.content.includes('学而不思则罔'));
  assert.equal(suite.marquees.length, 1);
  assert.equal(suite.active_qr_card?.title, '英语听力问卷');
  assert.equal(suite.photo_wall.length, 1);
  assert.equal(suite.automations.length, 1);
  assert.equal(suite.runtime_prefs.watchdog_reload_hour, 3);
  assert.equal(suite.pending_remote_commands.length, 1);

  // Ack remote command
  const ackRes = await call('/api/display/remote/ack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: suite.pending_remote_commands[0].id })
  });
  assert.equal(ackRes.status, 200);
  const suiteAfterAck = (await (await call('/api/display/classroom-suite')).json()).data;
  assert.equal(suiteAfterAck.pending_remote_commands.length, 0);

  // 12. Live Display Snapshot & Request
  const snapRes = await call('/api/display/snapshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      terminal_id: 'display-os-main',
      system_id: 'display-os',
      mode: 'desktop',
      title: 'Display OS 桌面',
      summary: { width: 1280, height: 720 },
      preview_data_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    })
  });
  assert.equal(snapRes.status, 200);
  const snaps = (await (await call('/api/admin/snapshots')).json()).data;
  assert.equal(snaps.length, 1);
  assert.equal(snaps[0].terminal_id, 'display-os-main');

  // 13. Audit Logs + Full Config Backup & Restore
  const auditRes = await call('/api/admin/audit-logs');
  assert.equal(auditRes.status, 200);
  const logs = (await auditRes.json()).data;
  assert.ok(Array.isArray(logs) && logs.length > 0);

  const backupRes = await call('/api/admin/config-backup');
  assert.equal(backupRes.status, 200);
  const backup = (await backupRes.json()).data;
  assert.equal(backup.homework.length, 1);
  assert.equal(backup.marquees.length, 1);

  const restoreRes = await call('/api/admin/config-restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(backup)
  });
  assert.equal(restoreRes.status, 200);
});
