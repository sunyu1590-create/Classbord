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

function buildMinimalDocxBytes(headingText, bodyText) {
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${headingText}</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>${bodyText}</w:t></w:r></w:p>
  </w:body>
</w:document>`;
  const nameBytes = new TextEncoder().encode('word/document.xml');
  const dataBytes = new TextEncoder().encode(xml);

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
  cv.setUint32(42, 0, true);
  cdh.set(nameBytes, 46);

  const cdOffset = lfh.length + dataBytes.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, cdh.length, true);
  ev.setUint32(16, cdOffset, true);

  const out = new Uint8Array(lfh.length + dataBytes.length + cdh.length + eocd.length);
  out.set(lfh, 0);
  out.set(dataBytes, lfh.length);
  out.set(cdh, cdOffset);
  out.set(eocd, cdOffset + cdh.length);
  return out;
}

test('v6 Classroom File Transfer Assistant: multi-format upload, default auto-approve, Word/PDF/Video range, present & promote', async () => {
  const sqlite = new Database(':memory:');
  const migrations = await loadLocalMigrations();
  applyLocalMigrations(sqlite, migrations);
  const SESSION_SECRET = 'v6-test-session-secret-0123456789abcdef-0123456789abcdef';
  const salt = randomBytes(16);
  const digest = pbkdf2Sync('test-password-123' + '\0' + SESSION_SECRET, salt, 210000, 32, 'sha256').toString('base64url');
  const env = {
    DB: createD1Adapter(sqlite),
    BUCKET: createMemoryBucket(),
    SESSION_SECRET,
    ADMIN_PASSWORD_HASH: ['pbkdf2-sha256', '210000', salt.toString('base64url'), digest].join('$')
  };

  async function req(urlPath, { method = 'GET', body, headers = {} } = {}) {
    const reqHeaders = new Headers({ Origin: 'https://classnote.test', ...headers });
    let payload = body;
    if (body && !(body instanceof Uint8Array) && !(body instanceof FormData) && typeof body !== 'string') {
      reqHeaders.set('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    const response = await worker.fetch(new Request(`https://classnote.test${urlPath}`, { method, headers: reqHeaders, body: payload }), env);
    const ct = response.headers.get('Content-Type') || '';
    const json = ct.includes('application/json') ? await response.json() : null;
    return { status: response.status, headers: response.headers, json, data: json?.data ?? json, response };
  }

  // Admin login
  const login = await req('/api/admin/login', { method: 'POST', body: { password: 'test-password-123' } });
  assert.equal(login.status, 200);
  const cookie = (login.headers.get('Set-Cookie') || '').split(';')[0];
  const csrf = login.data.csrf_token;
  const adminHdrs = { Cookie: cookie, 'X-CSRF-Token': csrf };

  // 1. Default config is auto-approve (require_approval === false)
  const initAdmin = await req('/api/admin/transfer/items', { headers: adminHdrs });
  assert.equal(initAdmin.status, 200);
  assert.equal(initAdmin.data.config.require_approval, false);
  const token = initAdmin.data.token_info.token;
  assert.ok(token.length >= 16);

  // 2. Mobile sends text message
  const txtRes = await req(`/api/public/transfer/${token}/send`, {
    method: 'POST',
    body: { text_content: '晚自习数学作业：完成课本 P88 第 1-5 题' }
  });
  assert.equal(txtRes.status, 201);
  assert.equal(txtRes.data.item_type, 'text');
  assert.equal(txtRes.data.status, 'approved');

  // 3. Mobile uploads Word (.docx) file
  const docxBytes = buildMinimalDocxBytes('期中数学讲评教案', '重点突破二次函数最值问题');
  const docxRes = await req(`/api/public/transfer/${token}/send`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'X-Filename': encodeURIComponent('期中数学讲评教案.docx')
    },
    body: docxBytes
  });
  assert.equal(docxRes.status, 201);
  assert.equal(docxRes.data.item_type, 'word');
  assert.ok(docxRes.data.file_url.startsWith('/api/media/word/'));

  const wordFetch = await req(docxRes.data.file_url);
  assert.equal(wordFetch.status, 200);

  // 4. Mobile uploads PDF file
  const pdfBytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const pdfRes = await req(`/api/public/transfer/${token}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/pdf', 'X-Filename': encodeURIComponent('物理实验报告.pdf') },
    body: pdfBytes
  });
  assert.equal(pdfRes.status, 201);
  assert.equal(pdfRes.data.item_type, 'pdf');

  // 5. Mobile uploads Video file & verify HTTP 206 Range streaming
  const mp4Bytes = new Uint8Array(64).fill(0x41);
  const vidRes = await req(`/api/public/transfer/${token}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'video/mp4', 'X-Filename': encodeURIComponent('化学实验演示.mp4') },
    body: mp4Bytes
  });
  assert.equal(vidRes.status, 201);
  assert.equal(vidRes.data.item_type, 'video');
  const rangeFetch = await req(vidRes.data.file_url, { headers: { Range: 'bytes=0-15' } });
  assert.equal(rangeFetch.status, 206);

  // 6. Mobile one-click present Word doc to display -> reflected in /api/display/classroom-suite
  const presRes = await req(`/api/public/transfer/${token}/items/${docxRes.data.id}/present`, { method: 'POST' });
  assert.equal(presRes.status, 200);
  const suite = await req('/api/display/classroom-suite');
  assert.equal(suite.status, 200);
  assert.equal(suite.data.active_transfer_item.id, docxRes.data.id);
  assert.equal(suite.data.active_transfer_item.item_type, 'word');

  // 7. Admin sends reply text & promotes PDF to permanent media library
  const adminSend = await req('/api/admin/transfer/send', {
    method: 'POST',
    headers: adminHdrs,
    body: { text_content: '收到，已在大屏打开讲评！' }
  });
  assert.equal(adminSend.status, 201);
  assert.equal(adminSend.data.sender_role, 'admin');

  const promote = await req(`/api/admin/transfer/items/${pdfRes.data.id}/promote`, { method: 'POST', headers: adminHdrs });
  assert.equal(promote.status, 200);
  assert.ok(promote.data.promoted_media_id);

  // 8. Refresh QR revokes old token
  const refresh = await req('/api/admin/transfer/token/refresh', { method: 'POST', headers: adminHdrs, body: { ttl_minutes: 60 } });
  assert.equal(refresh.status, 201);
  const oldCheck = await req(`/api/public/transfer/${token}/items`);
  assert.equal(oldCheck.status, 410);
});
