const ASSETS = JSON.parse('__CLASSNOTE_ASSET_JSON__');

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_TITLE = 300;
const MAX_CONTENT = 100000;
const SESSION_COOKIE = 'classnote.sid';
const SESSION_TTL = 14 * 24 * 60 * 60;
const encoder = new TextEncoder();
const DEFAULT_DISPLAY_SETTINGS = Object.freeze({
  mode: 'standard', theme: 'dark', title_size: 58, body_size: 30, line_height: 1.7,
  library_visible: true, library_width: 23, show_brand: true, show_clock: true,
  hide_header_in_immersive: false,
  auto_standby: false, empty_strategy: 'latest', wake_on_publish: true,
  auto_page_turn: false, page_interval: 12
});

class HttpError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function responseHeaders(extra = {}) {
  return new Headers({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Content-Security-Policy': "default-src 'self'; base-uri 'self'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; media-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'",
    ...extra
  });
}

function json(data, status = 200, message = 'OK', headers = {}) {
  return new Response(JSON.stringify({ success: status < 400, data, message }), {
    status,
    headers: responseHeaders({ 'Content-Type': 'application/json; charset=utf-8', ...headers })
  });
}

function rawJson(data, headers = {}) {
  return new Response(JSON.stringify(data), { headers: responseHeaders({ 'Content-Type': 'application/json; charset=utf-8', ...headers }) });
}

function error(status, message, data = null) {
  throw new HttpError(status, message, data);
}

function timestamp() { return new Date().toISOString(); }
function dateToday() { return timestamp().slice(0, 10); }
function encodeBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}
function decodeBase64Url(value) {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
function randomToken(size = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return encodeBase64Url(bytes);
}

async function signature(value, secret) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return encodeBase64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}

function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

function cookieValue(request, name) {
  const cookieHeader = request.headers.get('Cookie') || '';
  for (const pair of cookieHeader.split(';')) {
    const split = pair.trim().indexOf('=');
    if (split < 0) continue;
    if (pair.slice(0, split).trim() === name) {
      try { return decodeURIComponent(pair.slice(split + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

function getDb(env) {
  if (!env.DB) error(503, '站点数据库尚未连接。');
  return env.DB;
}

function requireSecret(env) {
  const secret = env.SESSION_SECRET;
  if (typeof secret !== 'string' || encoder.encode(secret).length < 32) error(503, '站点会话密钥尚未配置。');
  return secret;
}

async function first(db, sql, ...values) {
  return db.prepare(sql).bind(...values).first();
}
async function all(db, sql, ...values) {
  const result = await db.prepare(sql).bind(...values).all();
  return result.results || [];
}
async function run(db, sql, ...values) {
  return db.prepare(sql).bind(...values).run();
}

async function logAction(db, action, target = null, details = {}) {
  await run(db, 'INSERT INTO system_logs(action,target,details,created_at) VALUES(?,?,?,?)', action,
    target == null ? null : String(target), JSON.stringify(details), timestamp());
}

async function readSession(request, db, env) {
  const value = cookieValue(request, SESSION_COOKIE);
  if (!value) return null;
  const dot = value.lastIndexOf('.');
  if (dot < 1) return null;
  const sid = value.slice(0, dot);
  const supplied = value.slice(dot + 1);
  let expected;
  try { expected = await signature(sid, requireSecret(env)); } catch { return null; }
  if (!safeEqual(supplied, expected)) return null;
  const session = await first(db, 'SELECT sid,csrf_token,expires_at FROM admin_sessions WHERE sid=?', sid);
  if (!session || session.expires_at <= timestamp()) {
    if (session) await run(db, 'DELETE FROM admin_sessions WHERE sid=?', sid);
    return null;
  }
  return session;
}

async function issueSession(request, db, env) {
  const existing = await readSession(request, db, env);
  if (existing) return { session: existing, cookie: null };
  const secret = requireSecret(env);
  const sid = randomToken();
  const csrf = randomToken();
  const created = timestamp();
  const expires = new Date(Date.now() + SESSION_TTL * 1000).toISOString();
  await run(db, 'INSERT INTO admin_sessions(sid,csrf_token,expires_at,created_at) VALUES(?,?,?,?)', sid, csrf, expires, created);
  const signed = `${sid}.${await signature(sid, secret)}`;
  const cookie = `${SESSION_COOKIE}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${SESSION_TTL}`;
  return { session: { sid, csrf_token: csrf, expires_at: expires }, cookie };
}

async function requireCsrf(request, db, env) {
  const session = await readSession(request, db, env);
  if (!session || !safeEqual(request.headers.get('X-CSRF-Token'), session.csrf_token)) {
    error(403, '写入请求缺少有效的会话 CSRF Token。');
  }
  return session;
}

async function readJson(request) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > MAX_BODY_BYTES) error(413, '请求内容超过 5 MB 限制。');
  if (!request.body) return {};
  const reader = request.body.getReader();
  const parts = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      error(413, '请求内容超过 5 MB 限制。');
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { error(400, '请求 JSON 格式无效。'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) error(400, '请求内容必须是 JSON 对象。');
  return parsed;
}

async function readMedia(request, maxBytes) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > maxBytes) error(413, '媒体文件过大。');
  if (!request.body) error(400, '请选择媒体文件。');
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); error(413, '媒体文件过大。'); }
    chunks.push(value);
  }
  if (!total) error(400, '媒体文件为空。');
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function mediaType(bytes, declared) {
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  if (declared === 'image/png' && bytes[0] === 137 && ascii(1, 4) === 'PNG') return ['image', 'image/png'];
  if (declared === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return ['image', 'image/jpeg'];
  if (declared === 'image/gif' && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return ['image', 'image/gif'];
  if (declared === 'image/webp' && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return ['image', 'image/webp'];
  if (declared === 'video/mp4' && ascii(4, 8) === 'ftyp') return ['video', 'video/mp4'];
  if (declared === 'video/webm' && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return ['video', 'video/webm'];
  error(400, '仅支持 PNG、JPEG、GIF、WebP、MP4 和 WebM 文件。');
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysByMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const days = daysByMonth[month - 1];
  return day >= 1 && day <= days;
}

function validateEntry(input, publishing = false) {
  const errors = [];
  const date = input?.date;
  const title = input?.title ?? '';
  const content = input?.content ?? '';
  if (!isValidDate(date)) errors.push('日期必须是有效的 YYYY-MM-DD。');
  if (typeof title !== 'string' || title.length > MAX_TITLE) errors.push(`标题不能超过 ${MAX_TITLE} 个字符。`);
  if (typeof content !== 'string' || content.length > MAX_CONTENT) errors.push(`正文不能超过 ${MAX_CONTENT} 个字符。`);
  if (publishing && typeof content === 'string' && !content.trim()) errors.push('正式知识点正文不能为空。');
  if (errors.length) error(400, errors.join(' '), { errors });
  return { date, title, content };
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function validateDisplaySettings(input, current = DEFAULT_DISPLAY_SETTINGS) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) error(400, '大屏设置格式无效。');
  const next = { ...current };
  const enums = { mode: ['standard', 'immersive', 'standby'], theme: ['dark', 'light', 'system'], empty_strategy: ['latest', 'standby'] };
  for (const [key, allowed] of Object.entries(enums)) {
    if (input[key] === undefined) continue;
    if (!allowed.includes(input[key])) error(400, `大屏设置 ${key} 无效。`);
    next[key] = input[key];
  }
  const numbers = { title_size: [40, 88], body_size: [20, 54], line_height: [1.3, 2.2], library_width: [18, 34], page_interval: [5, 180] };
  for (const [key, [minimum, maximum]] of Object.entries(numbers)) {
    if (input[key] === undefined) continue;
    const value = Number(input[key]);
    if (!Number.isFinite(value) || value < minimum || value > maximum) error(400, `大屏设置 ${key} 超出范围。`);
    next[key] = key === 'line_height' ? Math.round(value * 100) / 100 : Math.round(value);
  }
  for (const key of ['library_visible', 'show_brand', 'show_clock', 'hide_header_in_immersive', 'auto_standby', 'wake_on_publish', 'auto_page_turn']) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'boolean') error(400, `大屏设置 ${key} 必须为布尔值。`);
    next[key] = input[key];
  }
  return next;
}

function decodeDisplaySettings(raw) {
  try { return validateDisplaySettings(JSON.parse(raw || '{}')); }
  catch { return { ...DEFAULT_DISPLAY_SETTINGS }; }
}

function shapeDisplayState(row) {
  if (!row) return {
    settings: { ...DEFAULT_DISPLAY_SETTINGS }, config_revision: 0,
    control: { source: 'history', entry_id: null, page: 1, revision: 0 }, updated_at: null
  };
  return {
    settings: decodeDisplaySettings(row.settings), config_revision: Number(row.config_revision || 0),
    control: {
      source: row.control_source === 'queue' ? 'queue' : 'history',
      entry_id: row.current_entry_id == null ? null : Number(row.current_entry_id),
      page: Math.max(1, Number(row.current_page || 1)), revision: Number(row.control_revision || 0)
    },
    updated_at: row.updated_at || null
  };
}

async function readDisplayState(db) {
  return shapeDisplayState(await first(db, 'SELECT * FROM display_state WHERE id=1'));
}

function searchParts(url) {
  const where = [];
  const values = [];
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const query = url.searchParams.get('q');
  if (from) {
    if (!isValidDate(from)) error(400, '起始日期无效。');
    where.push('date >= ?'); values.push(from);
  }
  if (to) {
    if (!isValidDate(to)) error(400, '结束日期无效。');
    where.push('date <= ?'); values.push(to);
  }
  if (from && to && from > to) error(400, '起始日期不能晚于结束日期。');
  if (query) {
    if (query.length > 300) error(400, '搜索内容不能超过 300 个字符。');
    const trimmed = query.trim();
    if (trimmed) {
      where.push('(instr(lower(title),lower(?)) > 0 OR instr(lower(content),lower(?)) > 0)');
      values.push(trimmed, trimmed);
    }
  }
  return { where, values };
}

function pageParts(url) {
  const rawLimit = url.searchParams.get('limit');
  const rawOffset = url.searchParams.get('offset');
  if (rawLimit === null && rawOffset === null) return { sql: '', values: [] };
  const limit = rawLimit === null ? 40 : Number(rawLimit);
  const offset = rawOffset === null ? 0 : Number(rawOffset);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
    error(400, '分页参数无效。');
  }
  return { sql: ' LIMIT ? OFFSET ?', values: [limit, offset] };
}

function parseTxt(text) {
  const records = [];
  const source = String(text).replace(/^\uFEFF/, '').trim();
  if (!source) return records;
  const chunks = source.split(/\r?\n(?:[ \t]*\r?\n)+(?=\d{4}-\d{2}-\d{2}(?:\s*\|[^\r\n]*)?\r?\n)/);
  for (const chunk of chunks) {
    const match = chunk.match(/^\s*(\d{4}-\d{2}-\d{2})(?:\s*\|\s*([^\r\n]*))?\r?\n([\s\S]*)$/);
    if (match) records.push({ date: match[1], title: match[2] || '', content: match[3].trimEnd() });
  }
  return records;
}

function normalizeImport(body) {
  if (Array.isArray(body.records)) return body.records;
  if (body.format === 'txt' && typeof body.text === 'string') return parseTxt(body.text);
  if (body.format === 'json' && typeof body.text === 'string') {
    let parsed;
    try { parsed = JSON.parse(body.text); } catch (cause) { error(400, `无法解析导入内容：${cause.message}`); }
    if (Array.isArray(parsed)) return parsed;
    for (const key of ['entries', 'knowledge', 'items', 'data']) if (Array.isArray(parsed?.[key])) return parsed[key];
    error(400, 'JSON 文件需要数组或 entries/knowledge/items/data 数组。');
  }
  if (Array.isArray(body.payload)) return body.payload;
  return [];
}

async function duplicateForDate(db, date, exceptId = null) {
  if (exceptId) return first(db, "SELECT id,date,title FROM knowledge_entries WHERE date=? AND status='published' AND id<>?", date, exceptId);
  return first(db, "SELECT id,date,title FROM knowledge_entries WHERE date=? AND status='published'", date);
}

async function addEntry(db, value, changeType = 'create', origin = 'native') {
  const created = timestamp();
  let result;
  try {
    result = await run(db, `INSERT INTO knowledge_entries(date,title,content,status,source,origin,created_at,updated_at)
      VALUES(?,?,?,'published','Cici老师',?,?,?)`, value.date, value.title, value.content, origin, created, created);
  } catch (cause) {
    if (/UNIQUE constraint failed|idx_entries_published_date/i.test(String(cause.message))) {
      const duplicate = await duplicateForDate(db, value.date);
      error(409, '该日期已有正式知识点，请打开原条目编辑。', {
        existing_entry: duplicate,
        edit_path: duplicate ? `/admin.html?edit=${duplicate.id}` : null
      });
    }
    throw cause;
  }
  let id = Number(result?.meta?.last_row_id);
  if (!Number.isSafeInteger(id) || id < 1) id = Number((await first(db, 'SELECT id FROM knowledge_entries WHERE date=? AND status=?', value.date, 'published'))?.id);
  await run(db, 'INSERT INTO knowledge_versions(entry_id,version_number,title,content,created_at,change_type) VALUES(?,1,?,?,?,?)',
    id, value.title, value.content, created, changeType);
  await logAction(db, 'entry.publish', id, { date: value.date, title: value.title });
  return first(db, 'SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE id=?', id);
}

async function publishDue(db) {
  const due = await all(db, "SELECT id,date,title,content FROM scheduled_entries WHERE status='pending' AND publish_at<=? ORDER BY publish_at,id LIMIT 20", timestamp());
  for (const item of due) {
    const claim = await run(db, "UPDATE scheduled_entries SET status='publishing',updated_at=? WHERE id=? AND status='pending'", timestamp(), item.id);
    if (!claim?.meta?.changes) continue;
    try {
      await addEntry(db, item, 'scheduled', 'schedule');
      await run(db, "UPDATE scheduled_entries SET status='published',updated_at=? WHERE id=?", timestamp(), item.id);
    } catch (cause) {
      if (cause instanceof HttpError && cause.status === 409) {
        await run(db, "UPDATE scheduled_entries SET status='conflict',updated_at=? WHERE id=?", timestamp(), item.id);
        await logAction(db, 'schedule.conflict', item.id, { date: item.date });
      } else {
        await run(db, "UPDATE scheduled_entries SET status='pending',updated_at=? WHERE id=?", timestamp(), item.id);
        throw cause;
      }
    }
  }
}

async function createBackup(env, kind = 'manual') {
  if (!env.BUCKET) error(503, '备份存储尚未连接。');
  const db = getDb(env);
  const snapshot = {
    format: 'classnote-d1-backup-v1',
    created_at: timestamp(),
    kind,
    entries: await all(db, 'SELECT * FROM knowledge_entries ORDER BY id'),
    display_queue: await all(db, 'SELECT * FROM display_queue ORDER BY position'),
    scheduled_entries: await all(db, 'SELECT * FROM scheduled_entries ORDER BY id'),
    versions: await all(db, 'SELECT * FROM knowledge_versions ORDER BY id'),
    drafts: await all(db, 'SELECT * FROM knowledge_drafts ORDER BY id'),
    logs: await all(db, 'SELECT * FROM system_logs ORDER BY id'),
    migration_history: await all(db, 'SELECT * FROM migration_history ORDER BY id')
  };
  const body = JSON.stringify(snapshot);
  const filename = `classnote-${Date.now()}-${randomToken(8)}.json`;
  await env.BUCKET.put(`backups/${filename}`, body, {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    customMetadata: { created_at: snapshot.created_at, kind, size: String(encoder.encode(body).length) }
  });
  await logAction(db, 'backup.create', filename, { kind, size: encoder.encode(body).length });
  await pruneBackups(env);
  return { filename, created_at: snapshot.created_at, size: encoder.encode(body).length, kind };
}

async function listBackupObjects(env) {
  if (!env.BUCKET) error(503, '备份存储尚未连接。');
  const objects = [];
  let cursor;
  do {
    const page = await env.BUCKET.list({ prefix: 'backups/classnote-', cursor, limit: 1000 });
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
}

async function pruneBackups(env) {
  const retention = Math.max(1, Math.min(1000, Number.parseInt(env.BACKUP_RETENTION || '20', 10) || 20));
  const objects = (await listBackupObjects(env)).sort((left, right) => String(right.uploaded).localeCompare(String(left.uploaded)));
  const expired = objects.slice(retention);
  for (const object of expired) await env.BUCKET.delete(object.key);
}

async function snapshotResponse(env, filename) {
  if (!/^[A-Za-z0-9_.-]+\.json$/.test(filename)) error(400, '备份文件名无效。');
  const object = await env.BUCKET?.get(`backups/${filename}`);
  if (!object) error(404, '找不到备份文件。');
  return new Response(object.body, {
    headers: responseHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store'
    })
  });
}

async function restoreSnapshot(db, snapshot) {
  if (!snapshot || snapshot.format !== 'classnote-d1-backup-v1' || !Array.isArray(snapshot.entries) ||
      !Array.isArray(snapshot.versions) || !Array.isArray(snapshot.drafts)) {
    error(400, '备份格式不受支持或文件已损坏。');
  }
  const statements = [
    db.prepare('DELETE FROM display_queue'), db.prepare('DELETE FROM scheduled_entries'), db.prepare('DELETE FROM knowledge_versions'), db.prepare('DELETE FROM knowledge_entries'),
    db.prepare('DELETE FROM knowledge_drafts'), db.prepare('DELETE FROM system_logs'),
    db.prepare('DELETE FROM migration_history')
  ];
  await db.batch(statements);
  const entryRows = snapshot.entries.filter(row => row && Number.isSafeInteger(Number(row.id)) && isValidDate(row.date) &&
    typeof row.title === 'string' && typeof row.content === 'string' && ['published', 'trash'].includes(row.status));
  const entryStatements = entryRows.map(row => db.prepare(`INSERT INTO knowledge_entries(id,date,title,content,status,source,origin,created_at,updated_at,deleted_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(Number(row.id), row.date, row.title, row.content, row.status,
      String(row.source || 'Cici老师'), String(row.origin || 'restore'), String(row.created_at || timestamp()),
      String(row.updated_at || timestamp()), row.deleted_at || null));
  for (let index = 0; index < entryStatements.length; index += 80) await db.batch(entryStatements.slice(index, index + 80));

  const entryIds = new Set(entryRows.map(row => Number(row.id)));
  const queueRows = (Array.isArray(snapshot.display_queue) ? snapshot.display_queue : []).filter(row => entryIds.has(Number(row.entry_id)) && Number.isSafeInteger(Number(row.position)));
  if (queueRows.length) await db.batch(queueRows.map(row => db.prepare('INSERT INTO display_queue(entry_id,position) VALUES(?,?)').bind(Number(row.entry_id), Number(row.position))));
  const versionRows = snapshot.versions.filter(row => row && entryIds.has(Number(row.entry_id)) &&
    Number.isSafeInteger(Number(row.id)) && Number.isSafeInteger(Number(row.version_number)) &&
    typeof row.title === 'string' && typeof row.content === 'string');
  const versionStatements = versionRows.map(row => db.prepare(`INSERT INTO knowledge_versions(id,entry_id,version_number,title,content,created_at,change_type)
    VALUES(?,?,?,?,?,?,?)`).bind(Number(row.id), Number(row.entry_id), Number(row.version_number), row.title, row.content,
      String(row.created_at || timestamp()), String(row.change_type || 'restore')));
  for (let index = 0; index < versionStatements.length; index += 80) await db.batch(versionStatements.slice(index, index + 80));

  const draftRows = (snapshot.drafts || []).filter(row => row && isValidDate(row.date) && typeof row.title === 'string' && typeof row.content === 'string');
  const draftStatements = draftRows.map(row => db.prepare(`INSERT INTO knowledge_drafts(id,date,title,content,updated_at)
    VALUES(?,?,?,?,?)`).bind(Number(row.id) || null, row.date, row.title, row.content, String(row.updated_at || timestamp())));
  for (let index = 0; index < draftStatements.length; index += 80) await db.batch(draftStatements.slice(index, index + 80));

  const scheduledRows = (Array.isArray(snapshot.scheduled_entries) ? snapshot.scheduled_entries : []).filter(row =>
    row && isValidDate(row.date) && typeof row.title === 'string' && typeof row.content === 'string' &&
    ['pending', 'published', 'conflict'].includes(row.status) && Number.isFinite(Date.parse(row.publish_at)));
  for (let index = 0; index < scheduledRows.length; index += 80) {
    await db.batch(scheduledRows.slice(index, index + 80).map(row => db.prepare(`INSERT INTO scheduled_entries(id,date,title,content,publish_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)`)
      .bind(Number(row.id) || null, row.date, row.title, row.content, row.publish_at, row.status, row.created_at || timestamp(), row.updated_at || timestamp())));
  }

  const logRows = (snapshot.logs || []).filter(row => row && typeof row.action === 'string');
  const logStatements = logRows.map(row => db.prepare('INSERT INTO system_logs(id,action,target,details,created_at) VALUES(?,?,?,?,?)')
    .bind(Number(row.id) || null, row.action, row.target == null ? null : String(row.target),
      typeof row.details === 'string' ? row.details : JSON.stringify(row.details || {}), String(row.created_at || timestamp())));
  for (let index = 0; index < logStatements.length; index += 80) await db.batch(logStatements.slice(index, index + 80));

  const historyRows = (snapshot.migration_history || []).filter(row => row && typeof row.source_hash === 'string');
  const historyStatements = historyRows.map(row => db.prepare(`INSERT INTO migration_history(id,source_hash,source_path,report_path,imported_count,skipped_count,created_at)
    VALUES(?,?,?,?,?,?,?)`).bind(Number(row.id) || null, row.source_hash, String(row.source_path || ''), String(row.report_path || ''),
      Number(row.imported_count) || 0, Number(row.skipped_count) || 0, String(row.created_at || timestamp())));
  for (let index = 0; index < historyStatements.length; index += 80) await db.batch(historyStatements.slice(index, index + 80));

  await logAction(db, 'backup.restore', null, { entries: entryRows.length, drafts: draftRows.length });
  if (typeof db.resetSequences === 'function') await db.resetSequences();
  return { entries: entryRows.length, drafts: draftRows.length, integrity: 'ok' };
}

async function importRecords(db, body) {
  const records = normalizeImport(body);
  if (!records.length) error(400, '没有可导入的记录。');
  if (records.length > 10000) error(400, '单次导入不能超过 10000 条记录。');
  const seen = new Set();
  const report = { total: records.length, imported: 0, skipped: 0, conflicts: [], errors: [] };
  for (let index = 0; index < records.length; index++) {
    let value;
    try { value = validateEntry(records[index], true); }
    catch (cause) { report.skipped++; report.errors.push({ record: index, message: cause.message }); continue; }
    if (seen.has(value.date)) {
      report.skipped++; report.conflicts.push({ record: index, date: value.date, reason: '导入文件内日期重复。' }); continue;
    }
    seen.add(value.date);
    const duplicate = await duplicateForDate(db, value.date);
    if (duplicate) {
      report.skipped++; report.conflicts.push({ record: index, date: value.date, existing_id: duplicate.id, reason: '该日期已有正式知识点。' }); continue;
    }
    try { await addEntry(db, value, 'import', 'import'); report.imported++; }
    catch (cause) {
      report.skipped++;
      if (cause instanceof HttpError && cause.status === 409) report.conflicts.push({ record: index, date: value.date, reason: cause.message });
      else report.errors.push({ record: index, message: cause.message });
    }
  }
  await logAction(db, 'data.import', null, { imported: report.imported, skipped: report.skipped });
  return report;
}

async function routeApi(request, env, url) {
  const db = getDb(env);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  const publicMedia = path.match(/^\/api\/media\/(image|video)\/([A-Za-z0-9_-]{20,80})$/);
  if (publicMedia && (method === 'GET' || method === 'HEAD')) {
    const object = await env.BUCKET?.get(`media/${publicMedia[1]}/${publicMedia[2]}`);
    if (!object) error(404, '找不到媒体文件。');
    const type = object.httpMetadata?.contentType || object.customMetadata?.type;
    if (!type || !type.startsWith(`${publicMedia[1]}/`)) error(404, '找不到媒体文件。');
    const headers = responseHeaders({ 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' });
    const range = request.headers.get('Range');
    if (range && method === 'GET') {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match) error(416, '媒体范围无效。');
      const size = Number(object.size);
      const suffix = !match[1] && match[2] ? Number(match[2]) : null;
      const start = suffix !== null ? Math.max(0, size - suffix) : Number(match[1] || 0);
      const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (start > end || start >= size) error(416, '媒体范围无效。');
      const bytes = new Uint8Array(await object.arrayBuffer());
      headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
      headers.set('Content-Length', String(end - start + 1));
      return new Response(bytes.slice(start, end + 1), { status: 206, headers });
    }
    headers.set('Content-Length', String(object.size));
    return new Response(method === 'HEAD' ? null : object.body, { headers });
  }

  if (path === '/api/display/state' && method === 'GET') {
    return json(await readDisplayState(db), 200, '大屏状态已同步。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/heartbeat' && method === 'POST') {
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) error(403, '大屏状态上报来源无效。');
    if (!(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) error(415, '大屏状态上报必须使用 JSON。');
    const body = await readJson(request);
    if (typeof body.terminal_id !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(body.terminal_id)) error(400, '大屏终端标识无效。');
    const entryId = body.entry_id == null ? null : validId(body.entry_id);
    if (body.entry_id != null && !entryId) error(400, '当前知识点标识无效。');
    const page = Number(body.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000) error(400, '当前页码无效。');
    const terminalKind = body.kind === 'preview' ? 'preview' : 'screen';
    const state = await readDisplayState(db);
    const mode = ['standard', 'immersive', 'standby'].includes(body.mode) ? body.mode : state.settings.mode;
    const now = timestamp();
    await run(db, `INSERT INTO display_terminals(terminal_id,terminal_kind,last_seen,entry_id,current_page,mode,config_revision,control_revision)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(terminal_id) DO UPDATE SET terminal_kind=excluded.terminal_kind,last_seen=excluded.last_seen,
      entry_id=excluded.entry_id,current_page=excluded.current_page,mode=excluded.mode,
      config_revision=excluded.config_revision,control_revision=excluded.control_revision`,
    body.terminal_id, terminalKind, now, entryId, page, mode, state.config_revision, state.control.revision);
    return json({ last_seen: now }, 200, '大屏状态已上报。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/queue' && method === 'GET') {
    await publishDue(db);
    return json(await all(db, `SELECT e.id,e.date,e.title,e.content,e.source,e.created_at,e.updated_at FROM display_queue q JOIN knowledge_entries e ON e.id=q.entry_id WHERE e.status='published' ORDER BY q.position`));
  }
  if (path === '/api/knowledge' && method === 'GET') {
    await publishDue(db);
    return json(await all(db, "SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE status='published' ORDER BY date DESC,id DESC"));
  }
  const publicEntry = path.match(/^\/api\/knowledge\/([^/]+)$/);
  if (publicEntry && method === 'GET') {
    const id = validId(decodeURIComponent(publicEntry[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const entry = await first(db, "SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE id=? AND status='published'", id);
    if (!entry) error(404, '找不到该正式知识点。');
    return json(entry);
  }

  if (path === '/api/admin/session' && method === 'GET') {
    const issued = await issueSession(request, db, env);
    return json({ csrf_token: issued.session.csrf_token, expires_at: issued.session.expires_at }, 200, '会话已就绪。',
      issued.cookie ? { 'Set-Cookie': issued.cookie, 'Cache-Control': 'no-store' } : { 'Cache-Control': 'no-store' });
  }
  if (!path.startsWith('/api/admin/')) error(404, '找不到该 API。');

  let session = null;
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) session = await requireCsrf(request, db, env);

  if (path === '/api/admin/display/settings' && method === 'GET') {
    return json(await readDisplayState(db), 200, '大屏设置已读取。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/display/settings' && method === 'PUT') {
    const body = await readJson(request);
    const row = await first(db, 'SELECT settings FROM display_state WHERE id=1');
    const current = row ? decodeDisplaySettings(row.settings) : { ...DEFAULT_DISPLAY_SETTINGS };
    const settings = validateDisplaySettings(body.settings || body, current);
    const now = timestamp();
    await run(db, 'UPDATE display_state SET settings=?,config_revision=config_revision+1,updated_at=? WHERE id=1', JSON.stringify(settings), now);
    await logAction(db, 'display.settings', null, { mode: settings.mode, theme: settings.theme });
    return json(await readDisplayState(db), 200, '大屏设置已保存。');
  }
  if (path === '/api/admin/display/control' && method === 'PUT') {
    await publishDue(db);
    const body = await readJson(request);
    const previous = await first(db, 'SELECT control_source,current_entry_id,current_page FROM display_state WHERE id=1');
    const source = body.source ?? previous?.control_source ?? 'history';
    if (!['history', 'queue'].includes(source)) error(400, '展示内容来源无效。');
    const hasEntryId = Object.prototype.hasOwnProperty.call(body, 'entry_id');
    const entryId = hasEntryId ? (body.entry_id === null ? null : validId(body.entry_id)) : (previous?.current_entry_id == null ? null : Number(previous.current_entry_id));
    if (hasEntryId && body.entry_id !== null && !entryId) error(400, '展示内容标识无效。');
    if (entryId != null) {
      const entry = await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='published'", entryId);
      if (!entry) error(404, '该知识点不存在或已移入回收站。');
      if (source === 'queue' && !await first(db, 'SELECT entry_id FROM display_queue WHERE entry_id=?', entryId)) error(400, '所选知识点不在展示队列中。');
    }
    const page = body.page === undefined ? Math.max(1, Number(previous?.current_page || 1)) : Number(body.page);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000) error(400, '页码必须在 1 到 1000 之间。');
    await run(db, `UPDATE display_state SET control_source=?,current_entry_id=?,current_page=?,control_revision=control_revision+1,updated_at=? WHERE id=1`, source, entryId, page, timestamp());
    await logAction(db, 'display.control', entryId, { source, page });
    return json(await readDisplayState(db), 200, '大屏指令已发送。');
  }
  if (path === '/api/admin/display/status' && method === 'GET') {
    const [state, terminal] = await Promise.all([
      readDisplayState(db), first(db, "SELECT terminal_id,last_seen,entry_id,current_page,mode FROM display_terminals WHERE terminal_kind='screen' ORDER BY last_seen DESC LIMIT 1")
    ]);
    const lastSeen = terminal?.last_seen || null;
    const online = Boolean(lastSeen && Date.now() - Date.parse(lastSeen) <= 30_000);
    return json({ online, last_seen: lastSeen, entry_id: terminal?.entry_id == null ? null : Number(terminal.entry_id), page: Number(terminal?.current_page || 1), mode: terminal?.mode || null, display: state }, 200, '大屏连接状态已读取。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/admin/media' && method === 'POST') {
    if (!env.BUCKET) error(503, '媒体存储尚未连接。');
    const declared = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    const max = declared.startsWith('image/') ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    const bytes = await readMedia(request, max);
    const [kind, type] = mediaType(bytes, declared);
    const id = randomToken(24);
    await env.BUCKET.put(`media/${kind}/${id}`, bytes, { httpMetadata: { contentType: type }, customMetadata: { type } });
    await logAction(db, 'media.upload', id, { kind, bytes: bytes.length });
    return json({ url: `/api/media/${kind}/${id}`, kind, bytes: bytes.length }, 201, '媒体已上传。');
  }

  if (path === '/api/admin/scheduled' && method === 'GET') {
    return json(await all(db, "SELECT id,date,title,content,publish_at,status,created_at,updated_at FROM scheduled_entries WHERE status IN ('pending','conflict') ORDER BY publish_at,id"));
  }
  if (path === '/api/admin/scheduled' && method === 'POST') {
    const body = await readJson(request);
    const value = validateEntry(body, true);
    if (typeof body.publish_at !== 'string' || !Number.isFinite(Date.parse(body.publish_at)) ||
      new Date(body.publish_at).toISOString() !== body.publish_at || body.publish_at <= timestamp()) error(400, '请选择未来的发布时间。');
    const duplicate = await duplicateForDate(db, value.date);
    if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: `/admin.html?edit=${duplicate.id}` });
    const occupied = await first(db, "SELECT id FROM scheduled_entries WHERE date=? AND status IN ('pending','publishing')", value.date);
    if (occupied) error(409, '该日期已有待发布知识点。');
    const now = timestamp();
    const result = await run(db, "INSERT INTO scheduled_entries(date,title,content,publish_at,status,created_at,updated_at) VALUES(?,?,?,?,'pending',?,?)", value.date, value.title, value.content, body.publish_at, now, now);
    await logAction(db, 'schedule.create', result.meta.last_row_id, { date: value.date, publish_at: body.publish_at });
    return json({ id: Number(result.meta.last_row_id), ...value, publish_at: body.publish_at, status: 'pending' }, 201, '已设置定时发布。');
  }
  const scheduledRecord = path.match(/^\/api\/admin\/scheduled\/(\d+)$/);
  if (scheduledRecord) {
    const id = validId(scheduledRecord[1]);
    const record = await first(db, 'SELECT * FROM scheduled_entries WHERE id=?', id);
    if (!record) error(404, '找不到定时知识点。');
    if (method === 'GET') return json(record);
    if (method === 'DELETE') {
      if (record.status !== 'pending' && record.status !== 'conflict') error(409, '该知识点已发布，无法取消。');
      await run(db, 'DELETE FROM scheduled_entries WHERE id=?', id);
      await logAction(db, 'schedule.cancel', id, { date: record.date });
      return json({ id }, 200, '已取消定时发布。');
    }
    if (method === 'PUT') {
      if (record.status !== 'pending' && record.status !== 'conflict') error(409, '该知识点已发布，无法修改。');
      const body = await readJson(request);
      const value = validateEntry(body, true);
      if (typeof body.publish_at !== 'string' || !Number.isFinite(Date.parse(body.publish_at)) ||
        new Date(body.publish_at).toISOString() !== body.publish_at || body.publish_at <= timestamp()) error(400, '请选择未来的发布时间。');
      const duplicate = await duplicateForDate(db, value.date);
      if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate });
      const occupied = await first(db, "SELECT id FROM scheduled_entries WHERE date=? AND id<>? AND status IN ('pending','publishing')", value.date, id);
      if (occupied) error(409, '该日期已有待发布知识点。');
      await run(db, "UPDATE scheduled_entries SET date=?,title=?,content=?,publish_at=?,status='pending',updated_at=? WHERE id=?", value.date, value.title, value.content, body.publish_at, timestamp(), id);
      await logAction(db, 'schedule.update', id, { date: value.date, publish_at: body.publish_at });
      return json({ id, ...value, publish_at: body.publish_at, status: 'pending' }, 200, '定时发布已更新。');
    }
  }

  if (path === '/api/admin/queue' && method === 'GET') {
    return json(await all(db, `SELECT e.id,e.date,e.title,e.content FROM display_queue q JOIN knowledge_entries e ON e.id=q.entry_id WHERE e.status='published' ORDER BY q.position`));
  }
  if (path === '/api/admin/queue' && method === 'PUT') {
    const body = await readJson(request);
    if (!Array.isArray(body.ids) || body.ids.length > 500 || body.ids.some(id => !validId(id)) || new Set(body.ids.map(Number)).size !== body.ids.length) error(400, '队列内容无效。');
    const ids = body.ids.map(Number);
    for (const id of ids) if (!await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='published'", id)) error(400, '队列中包含不存在或未发布的知识点。');
    await db.batch([db.prepare('DELETE FROM display_queue'), ...ids.map((id, position) => db.prepare('INSERT INTO display_queue(entry_id,position) VALUES(?,?)').bind(id, position))]);
    await logAction(db, 'queue.update', null, { count: ids.length });
    return json({ ids }, 200, '展示队列已保存。');
  }

  if (path === '/api/admin/dashboard' && method === 'GET') {
    const [total, drafts, todayEntry, recent] = await Promise.all([
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE status='published'"),
      first(db, 'SELECT COUNT(*) AS count FROM knowledge_drafts'),
      first(db, "SELECT id,date,title,content,updated_at FROM knowledge_entries WHERE status='published' AND date=?", dateToday()),
      all(db, "SELECT id,date,title,content,updated_at FROM knowledge_entries WHERE status='published' ORDER BY date DESC,id DESC LIMIT 8")
    ]);
    return json({ today: dateToday(), today_entry: todayEntry || null, total: Number(total?.count || 0), drafts: Number(drafts?.count || 0), recent });
  }

  if (path === '/api/admin/entries' && method === 'GET') {
    const { where, values } = searchParts(url);
    const page = pageParts(url);
    const sql = `SELECT id,date,title,content,source,origin,created_at,updated_at FROM knowledge_entries WHERE status='published'${where.length ? ` AND ${where.join(' AND ')}` : ''} ORDER BY date DESC,id DESC${page.sql}`;
    return json(await all(db, sql, ...values, ...page.values));
  }
  if (path === '/api/admin/entries' && method === 'POST') {
    const value = validateEntry(await readJson(request), true);
    const duplicate = await duplicateForDate(db, value.date);
    if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: `/admin.html?edit=${duplicate.id}` });
    return json(await addEntry(db, value), 201, '知识点已发布。');
  }

  const entryVersionsDiff = path.match(/^\/api\/admin\/entries\/([^/]+)\/versions\/diff$/);
  if (entryVersionsDiff && method === 'GET') {
    const id = validId(decodeURIComponent(entryVersionsDiff[1]));
    const from = Number.parseInt(url.searchParams.get('from'), 10);
    const to = Number.parseInt(url.searchParams.get('to'), 10);
    if (!id || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) error(400, '版本参数无效。');
    const left = await first(db, 'SELECT version_number,title,content,created_at,change_type FROM knowledge_versions WHERE entry_id=? AND version_number=?', id, from);
    const right = await first(db, 'SELECT version_number,title,content,created_at,change_type FROM knowledge_versions WHERE entry_id=? AND version_number=?', id, to);
    if (!left || !right) error(404, '找不到指定版本。');
    return json({ from: left, to: right, changed: left.title !== right.title || left.content !== right.content });
  }

  const entryVersionRestore = path.match(/^\/api\/admin\/entries\/([^/]+)\/versions\/([^/]+)\/restore$/);
  if (entryVersionRestore && method === 'POST') {
    const id = validId(decodeURIComponent(entryVersionRestore[1]));
    const versionId = validId(decodeURIComponent(entryVersionRestore[2]));
    if (!id || !versionId) error(400, '版本参数无效。');
    const entry = await first(db, 'SELECT * FROM knowledge_entries WHERE id=?', id);
    const version = await first(db, 'SELECT * FROM knowledge_versions WHERE id=? AND entry_id=?', versionId, id);
    if (!entry || entry.status !== 'published' || !version) error(404, '找不到可恢复的版本。');
    if (entry.title === version.title && entry.content === version.content) return json({ changed: false }, 200, '当前内容已与该版本一致。');
    const created = timestamp();
    await db.batch([
      db.prepare('UPDATE knowledge_entries SET title=?,content=?,updated_at=? WHERE id=?').bind(version.title, version.content, created, id),
      db.prepare(`INSERT INTO knowledge_versions(entry_id,version_number,title,content,created_at,change_type)
        SELECT ?,COALESCE(MAX(version_number),0)+1,?,?,?,'restore' FROM knowledge_versions WHERE entry_id=?`).bind(id, version.title, version.content, created, id)
    ]);
    const current = await first(db, 'SELECT COALESCE(MAX(version_number),0) AS version FROM knowledge_versions WHERE entry_id=?', id);
    await logAction(db, 'version.restore', id, { source_version: version.version_number, new_version: current.version });
    return json({ version: Number(current.version), entry: await first(db, 'SELECT id,date,title,content,updated_at FROM knowledge_entries WHERE id=?', id) }, 200,
      `已恢复为新版本 v${current.version}。`);
  }

  const entryVersions = path.match(/^\/api\/admin\/entries\/([^/]+)\/versions$/);
  if (entryVersions && method === 'GET') {
    const id = validId(decodeURIComponent(entryVersions[1]));
    if (!id) error(400, '知识点 ID 无效。');
    return json(await all(db, 'SELECT id,entry_id,version_number,title,content,created_at,change_type FROM knowledge_versions WHERE entry_id=? ORDER BY version_number DESC', id));
  }

  const entryPath = path.match(/^\/api\/admin\/entries\/([^/]+)$/);
  if (entryPath) {
    const id = validId(decodeURIComponent(entryPath[1]));
    if (!id) error(400, '知识点 ID 无效。');
    if (method === 'GET') {
      const entry = await first(db, "SELECT id,date,title,content,source,origin,created_at,updated_at FROM knowledge_entries WHERE id=? AND status='published'", id);
      if (!entry) error(404, '找不到该正式知识点。');
      return json(entry);
    }
    if (method === 'PUT') {
      const current = await first(db, "SELECT * FROM knowledge_entries WHERE id=? AND status='published'", id);
      if (!current) error(404, '找不到该正式知识点。');
      const value = validateEntry(await readJson(request), true);
      if (current.date !== value.date) {
        const duplicate = await duplicateForDate(db, value.date, id);
        if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: `/admin.html?edit=${duplicate.id}` });
      }
      if (current.date === value.date && current.title === value.title && current.content === value.content) {
        return json({ entry: current, changed: false }, 200, '内容没有变化。');
      }
      const created = timestamp();
      try {
        await db.batch([
          db.prepare('UPDATE knowledge_entries SET date=?,title=?,content=?,updated_at=? WHERE id=?').bind(value.date, value.title, value.content, created, id),
          db.prepare(`INSERT INTO knowledge_versions(entry_id,version_number,title,content,created_at,change_type)
            SELECT ?,COALESCE(MAX(version_number),0)+1,?,?,?,'edit' FROM knowledge_versions WHERE entry_id=?`).bind(id, value.title, value.content, created, id)
        ]);
      } catch (cause) {
        if (/UNIQUE constraint failed|idx_entries_published_date/i.test(String(cause.message))) {
          const duplicate = await duplicateForDate(db, value.date, id);
          error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: duplicate ? `/admin.html?edit=${duplicate.id}` : null });
        }
        throw cause;
      }
      const currentVersion = await first(db, 'SELECT COALESCE(MAX(version_number),0) AS version FROM knowledge_versions WHERE entry_id=?', id);
      await logAction(db, 'entry.update', id, { date: value.date, version: currentVersion.version });
      return json({ entry: await first(db, 'SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE id=?', id), changed: true, version: Number(currentVersion.version) }, 200, '新版本已保存。');
    }
    if (method === 'DELETE') {
      const deletedAt = timestamp();
      const result = await run(db, "UPDATE knowledge_entries SET status='trash',deleted_at=?,updated_at=? WHERE id=? AND status='published'", deletedAt, deletedAt, id);
      if (!Number(result.meta?.changes)) error(404, '找不到该正式知识点。');
      await logAction(db, 'entry.trash', id);
      return json({ id }, 200, '知识点已移入回收站。');
    }
  }

  if (path === '/api/admin/drafts' && method === 'GET') {
    const { where, values } = searchParts(url);
    const page = pageParts(url);
    const sql = `SELECT id,date,title,content,updated_at FROM knowledge_drafts${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC${page.sql}`;
    return json(await all(db, sql, ...values, ...page.values));
  }
  const draftPath = path.match(/^\/api\/admin\/drafts\/([^/]+)$/);
  if (draftPath) {
    const date = decodeURIComponent(draftPath[1]);
    if (!isValidDate(date)) error(400, '日期无效。');
    if (method === 'GET') return json(await first(db, 'SELECT id,date,title,content,updated_at FROM knowledge_drafts WHERE date=?', date) || null);
    if (method === 'PUT') {
      const body = await readJson(request);
      const value = validateEntry({ date, title: body.title ?? '', content: body.content ?? '' });
      const updated = timestamp();
      await run(db, `INSERT INTO knowledge_drafts(date,title,content,updated_at) VALUES(?,?,?,?)
        ON CONFLICT(date) DO UPDATE SET title=excluded.title,content=excluded.content,updated_at=excluded.updated_at`, value.date, value.title, value.content, updated);
      await logAction(db, 'draft.save', date, { title_length: value.title.length, content_length: value.content.length });
      return json({ ...value, updated_at: updated }, 200, '草稿已保存。');
    }
    if (method === 'DELETE') {
      const result = await run(db, 'DELETE FROM knowledge_drafts WHERE date=?', date);
      const deleted = Number(result.meta?.changes) > 0;
      if (deleted) await logAction(db, 'draft.delete', date);
      return json({ deleted }, 200, deleted ? '草稿已删除。' : '没有找到草稿。');
    }
  }

  if (path === '/api/admin/trash' && method === 'GET') {
    return json(await all(db, "SELECT id,date,title,content,source,created_at,updated_at,deleted_at FROM knowledge_entries WHERE status='trash' ORDER BY deleted_at DESC"));
  }
  const trashRestore = path.match(/^\/api\/admin\/trash\/([^/]+)\/restore$/);
  if (trashRestore && method === 'POST') {
    const id = validId(decodeURIComponent(trashRestore[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const entry = await first(db, "SELECT id,date,title FROM knowledge_entries WHERE id=? AND status='trash'", id);
    if (!entry) error(404, '找不到回收站条目。');
    const duplicate = await duplicateForDate(db, entry.date);
    if (duplicate) error(409, '该日期已存在正式知识点，无法恢复。', { existing_entry: duplicate });
    try {
      await run(db, "UPDATE knowledge_entries SET status='published',deleted_at=NULL,updated_at=? WHERE id=?", timestamp(), id);
    } catch (cause) {
      if (/UNIQUE constraint failed|idx_entries_published_date/i.test(String(cause.message))) {
        error(409, '该日期已存在正式知识点，无法恢复。', { existing_entry: await duplicateForDate(db, entry.date) });
      }
      throw cause;
    }
    await logAction(db, 'entry.restore', id, { date: entry.date });
    return json({ id }, 200, '知识点已恢复。');
  }
  const trashEntry = path.match(/^\/api\/admin\/trash\/([^/]+)$/);
  if (trashEntry && method === 'DELETE') {
    const id = validId(decodeURIComponent(trashEntry[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const body = await readJson(request);
    if (body.confirm_permanent !== true) error(400, '永久删除需要明确确认。');
    const exists = await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='trash'", id);
    if (!exists) error(404, '找不到回收站条目。');
    await logAction(db, 'entry.permanent_delete', id);
    await run(db, "DELETE FROM knowledge_entries WHERE id=? AND status='trash'", id);
    return json({ id }, 200, '知识点和关联版本已永久删除。');
  }

  if (path === '/api/admin/calendar' && method === 'GET') {
    const month = url.searchParams.get('month');
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`)) error(400, '月份格式应为 YYYY-MM。');
    const [year, monthNumber] = month.split('-').map(Number);
    const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
    const [entries, drafts] = await Promise.all([
      all(db, "SELECT id,date,title,content,'published' AS status FROM knowledge_entries WHERE status='published' AND date BETWEEN ? AND ? ORDER BY date", `${month}-01`, end),
      all(db, "SELECT id,date,title,content,'draft' AS status FROM knowledge_drafts WHERE date BETWEEN ? AND ? ORDER BY date", `${month}-01`, end)
    ]);
    return json({ month, entries, drafts });
  }

  if (path === '/api/admin/export.json' && method === 'GET') {
    return rawJson({
      exported_at: timestamp(),
      entries: await all(db, "SELECT date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE status='published' ORDER BY date DESC"),
      drafts: await all(db, 'SELECT date,title,content,updated_at FROM knowledge_drafts ORDER BY date DESC')
    }, { 'Content-Disposition': 'attachment; filename="classnote-export.json"' });
  }
  if (path === '/api/admin/export.txt' && method === 'GET') {
    const entries = await all(db, "SELECT date,title,content FROM knowledge_entries WHERE status='published' ORDER BY date DESC");
    const body = entries.map(entry => `${entry.date}${entry.title ? ` | ${entry.title}` : ''}\n${entry.content}`).join('\n\n');
    return new Response(body, { headers: responseHeaders({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="classnote-export.txt"' }) });
  }
  if (path === '/api/admin/import' && method === 'POST') {
    const report = await importRecords(db, await readJson(request));
    return json(report, 200, `导入完成：${report.imported} 条新增。`);
  }

  if (path === '/api/admin/backups' && method === 'GET') {
    const objects = await listBackupObjects(env);
    const backups = objects.map(object => ({
      filename: object.key.slice('backups/'.length),
      created_at: object.customMetadata?.created_at || object.uploaded?.toISOString?.() || String(object.uploaded || ''),
      size: object.size,
      kind: object.customMetadata?.kind || 'manual'
    })).sort((left, right) => right.created_at.localeCompare(left.created_at));
    return json(backups);
  }
  if (path === '/api/admin/backups' && method === 'POST') {
    await readJson(request);
    return json(await createBackup(env, 'manual'), 201, '备份已创建。');
  }
  const backupDownload = path.match(/^\/api\/admin\/backups\/([^/]+)\/download$/);
  if (backupDownload && method === 'GET') return snapshotResponse(env, decodeURIComponent(backupDownload[1]));
  const backupRestore = path.match(/^\/api\/admin\/backups\/([^/]+)\/restore$/);
  if (backupRestore && method === 'POST') {
    const body = await readJson(request);
    if (body.confirm !== true) error(400, '恢复备份需要明确确认。');
    const filename = decodeURIComponent(backupRestore[1]);
    if (!/^[A-Za-z0-9_.-]+\.json$/.test(filename)) error(400, '备份文件名无效。');
    const object = await env.BUCKET?.get(`backups/${filename}`);
    if (!object) error(404, '找不到备份文件。');
    const bytes = await object.arrayBuffer();
    if (bytes.byteLength > 100 * 1024 * 1024) error(413, '备份文件超过 100 MB 限制。');
    let snapshot;
    try { snapshot = JSON.parse(new TextDecoder().decode(bytes)); } catch { error(400, '备份文件不是有效 JSON。'); }
    await createBackup(env, 'pre-restore');
    const result = await restoreSnapshot(db, snapshot);
    return json({ ...result, pre_restore_backup: true }, 200, '备份已恢复，完整性检查通过。');
  }

  if (path === '/api/admin/integrity' && method === 'GET') {
    const [orphans, invalidDates, duplicates] = await Promise.all([
      first(db, 'SELECT COUNT(*) AS count FROM knowledge_versions v LEFT JOIN knowledge_entries e ON e.id=v.entry_id WHERE e.id IS NULL'),
      first(db, `SELECT COUNT(*) AS count FROM knowledge_entries WHERE length(date)<>10 OR date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
      first(db, "SELECT COUNT(*) AS count FROM (SELECT date FROM knowledge_entries WHERE status='published' GROUP BY date HAVING COUNT(*)>1)")
    ]);
    const foreignKeyViolations = Number(orphans?.count || 0);
    const violations = [];
    if (foreignKeyViolations) violations.push({ type: 'orphan_versions', count: foreignKeyViolations });
    if (Number(invalidDates?.count || 0)) violations.push({ type: 'invalid_dates', count: Number(invalidDates.count) });
    if (Number(duplicates?.count || 0)) violations.push({ type: 'duplicate_published_dates', count: Number(duplicates.count) });
    const integrity = violations.length ? 'failed' : 'ok';
    await logAction(db, 'database.integrity_check', null, { integrity, foreign_key_violations: foreignKeyViolations });
    return json({ integrity, foreign_key_violations: foreignKeyViolations, violations });
  }
  if (path === '/api/admin/status' && method === 'GET') {
    const [published, drafts, trash, backupObjects, databaseSize] = await Promise.all([
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE status='published'"),
      first(db, 'SELECT COUNT(*) AS count FROM knowledge_drafts'),
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE status='trash'"),
      env.BUCKET ? listBackupObjects(env) : Promise.resolve([]),
      env.RUNTIME_PLATFORM ? first(db, 'SELECT pg_database_size(current_database()) AS size_bytes') : Promise.resolve(null)
    ]);
    return json({
      node: env.RUNTIME_PLATFORM || 'Cloudflare Workers',
      uptime_seconds: typeof env.UPTIME_SECONDS === 'function' ? env.UPTIME_SECONDS() : null,
      database_size_bytes: databaseSize ? Number(databaseSize.size_bytes || 0) : null,
      data_dir: env.RUNTIME_PLATFORM ? '腾讯云 CloudBase PostgreSQL / 私有对象存储' : '托管的私有 D1 / R2 存储',
      published_count: Number(published?.count || 0),
      draft_count: Number(drafts?.count || 0), trash_count: Number(trash?.count || 0),
      backup_retention: Math.max(1, Number.parseInt(env.BACKUP_RETENTION || '20', 10) || 20),
      backup_count: backupObjects.length, secure_cookie: true
    });
  }
  if (path === '/api/admin/logs' && method === 'GET') {
    const requested = Number.parseInt(url.searchParams.get('limit') || '100', 10) || 100;
    const limit = Math.min(250, Math.max(1, requested));
    const logs = await all(db, 'SELECT id,action,target,details,created_at FROM system_logs ORDER BY id DESC LIMIT ?', limit);
    return json(logs.map(row => ({ ...row, details: (() => { try { return JSON.parse(row.details || '{}'); } catch { return {}; } })() })));
  }

  error(404, '找不到该 API。');
}

function assetPath(pathname) {
  if (pathname === '/') return '/display.html';
  if (pathname === '/admin' || pathname === '/admin/') return '/admin.html';
  if (pathname === '/display' || pathname === '/display/') return '/display.html';
  return pathname;
}

function serveAsset(request, pathname) {
  const asset = ASSETS[pathname];
  if (!asset) return new Response('Not found', { status: 404, headers: responseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }) });
  const previewFramePolicy = pathname === '/display.html' ? {
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self'; base-uri 'self'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'self'; img-src 'self' data:; media-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'"
  } : {};
  const headers = responseHeaders({
    'Content-Type': asset.contentType,
    'Cache-Control': pathname.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
    ...previewFramePolicy
  });
  const body = asset.encoding === 'base64'
    ? Uint8Array.from(atob(asset.body), character => character.charCodeAt(0))
    : asset.body;
  return new Response(request.method === 'HEAD' ? null : body, { headers });
}

async function handle(request, env) {
  try {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const apiResponse = await routeApi(request, env, url);
      return apiResponse;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: responseHeaders({ Allow: 'GET, HEAD' }) });
    return serveAsset(request, assetPath(url.pathname));
  } catch (cause) {
    const status = cause instanceof HttpError ? cause.status : 500;
    if (status >= 500) console.error('ClassNote request failed', request.method, new URL(request.url).pathname, cause?.stack || cause);
    const diagnostics = env.SESSION_SECRET && request.headers.get('x-classnote-diagnostics') === env.SESSION_SECRET;
    const message = status === 413 ? '请求内容超过 5 MB 限制。' : cause instanceof HttpError ? cause.message : diagnostics ? String(cause?.message || cause) : '服务器暂时无法处理该请求。';
    const data = cause instanceof HttpError ? cause.data : null;
    return json(data, status, message);
  }
}

export default {
  fetch: handle,
  async scheduled(event, env) {
    // A Cloudflare Cron Trigger can call daily, weekly, and monthly snapshots.
    // The hosting service must attach the corresponding cron expressions for this handler to run.
    try {
      await publishDue(getDb(env));
      const cron = String(event?.cron || '');
      if (['0 2 * * *', '0 2 * * 1', '0 2 1 * *'].includes(cron)) {
        const kind = cron === '0 2 * * 1' ? 'weekly' : cron === '0 2 1 * *' ? 'monthly' : 'daily';
        const today = dateToday();
        const alreadyCreated = (await listBackupObjects(env)).some(object =>
          object.customMetadata?.kind === kind && String(object.customMetadata?.created_at || '').slice(0, 10) === today
        );
        if (!alreadyCreated) await createBackup(env, kind);
      }
      return true;
    } catch (cause) {
      console.error('ClassNote scheduled backup failed', cause?.stack || cause);
      return false;
    }
  }
};
